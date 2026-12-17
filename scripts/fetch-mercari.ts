/**
 * メルカリの公開の検索結果ページ（ログインしない）から、監視カードの「販売中」の出品を集める。
 *   npm run fetch:mercari                   … 今回の順番のカードだけ（3時間で全カードを1周）
 *   npm run fetch:mercari -- --card OP05-119 … 1つのカード番号だけ
 *   npm run fetch:mercari -- --all           … 全カード（手元での確認用）
 *   npm run fetch:mercari -- --dry-run       … DB に書かずに結果だけ表示
 *
 * 守ること（CLAUDE.md）: ログインしない / リクエストの間は5秒以上 / 各カード3時間に1回程度 /
 * CAPTCHA 回避や IP 偽装はしない / ブロックを疑ったらその実行を止めて記録し、LINE で知らせる。
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { chromium, type Page } from "playwright";
import type { NormalizedListing } from "../src/lib/ebay/normalize";
import { matchTitle, type MatchCard, type MatchRules } from "../src/lib/matching/title";
import {
  buildSearchUrl,
  detectBlock,
  inRotation,
  isGoneFromSearch,
  isPriceChanged,
  soldAt,
  uniqueByExternalId,
  normalizeMercariItem,
  type MercariSearchSettings,
  type RawMercariItem,
} from "../src/lib/mercari/parse";
import { createDb, loadSettingsMap, sendAlert } from "./lib/common";

type Card = MatchCard & { user_id: string; game_id: string; name: string };

const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const ALL = args.includes("--all");
const ONLY_CARD = args.includes("--card") ? args[args.indexOf("--card") + 1]?.toUpperCase() : null;
const MIN_WAIT_SECONDS = 5; // 設定がこれより小さくても5秒は空ける

class BlockedError extends Error {}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** 検索ページを1回開いて、出品を読み取る（ページ内のスクロールは同じページの続きの表示だけ） */
async function readSearch(page: Page, url: string, maxItems: number) {
  const res = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45_000 });
  await page.waitForSelector('a[href^="/item/"], a[href^="/shops/product/"]', { timeout: 20_000 }).catch(() => null);

  let items: RawMercariItem[] = [];
  for (let i = 0; i < 8; i++) {
    items = await page.$$eval('a[href^="/item/"], a[href^="/shops/product/"]', (links) =>
      links.map((a) => ({
        href: a.getAttribute("href") ?? "",
        text: (a as HTMLElement).innerText.replace(/\s+/g, " "),
        alt: a.querySelector("img")?.getAttribute("alt") ?? null,
        img: a.querySelector("img")?.getAttribute("src") ?? null,
      })),
    );
    if (items.length >= maxItems) break;
    const before = items.length;
    await page.mouse.wheel(0, 2500);
    await sleep(1500);
    const after = await page.$$eval('a[href^="/item/"]', (l) => l.length);
    if (after <= before) break; // これ以上は出てこない
  }
  const reachedEnd = !(await page.$('[data-testid="pagination-next-button"]'));
  const check = {
    httpStatus: res?.status() ?? null,
    title: await page.title(),
    bodyText: (await page.evaluate(() => document.body?.innerText ?? "")).slice(0, 5000),
    itemCount: items.length,
  };
  const blocked = detectBlock(check);
  if (blocked) throw new BlockedError(blocked);
  return { items: items.slice(0, maxItems), reachedEnd };
}

async function saveListings(
  db: SupabaseClient,
  card: Card,
  list: (NormalizedListing & { converted: boolean })[],
  seen: { min: number; max: number } | null,
  order: string,
  reachedEnd: boolean,
) {
  const now = new Date().toISOString();
  const { data: existingRows, error } = await db
    .from("listings")
    .select("id, external_id, price, status")
    .eq("card_id", card.id)
    .eq("site", "mercari");
  if (error) throw new Error(`出品を読めませんでした: ${error.message}`);
  const existing = new Map((existingRows ?? []).map((r) => [r.external_id as string, r]));

  let created = 0;
  const seenIds = new Set<string>();
  for (const l of uniqueByExternalId(list)) {
    seenIds.add(l.external_id);
    const old = existing.get(l.external_id);
    if (!old) {
      const { converted: _converted, ...row } = l;
      void _converted;
      const { data, error: e } = await db
        .from("listings")
        .insert({ ...row, user_id: card.user_id, game_id: card.game_id, card_id: card.id, site: "mercari" })
        .select("id")
        .single();
      if (e?.code === "23505") continue; // すでに保存済み（同時に動いた等）。止めずに次へ
      if (e) throw new Error(`出品を保存できませんでした: ${e.message}`);
      await db.from("listing_prices").insert({ listing_id: data.id, user_id: card.user_id, price: l.price, currency: "JPY" });
      created++;
      continue;
    }
    // 写真は読み込みが遅れて取れないことがあるので、取れたときだけ上書きする
    const update: Record<string, unknown> = { title: l.title, last_seen_at: now };
    if (l.image_url) update.image_url = l.image_url;
    if (old.status !== "active") Object.assign(update, { status: "active", status_changed_at: now });
    if (isPriceChanged(Number(old.price), l.price, l.converted)) {
      update.price = l.price;
      update.price_changed_at = now;
      await db.from("listing_prices").insert({ listing_id: old.id, user_id: card.user_id, price: l.price, currency: "JPY" });
    }
    await db.from("listings").update(update).eq("id", old.id);
  }

  // 価格順に読んだ範囲に出てこない販売中の出品は、売り切れか削除（どちらかは分からないので removed）
  for (const old of existing.values()) {
    if (old.status !== "active" || seenIds.has(old.external_id as string)) continue;
    if (isGoneFromSearch(Number(old.price), seen, order, reachedEnd)) {
      await db.from("listings").update({ status: "removed", status_changed_at: now }).eq("id", old.id);
    }
  }
  return created;
}

/** 売り切れの検索で見つけた出品を「売れた」として保存する（売れた価格を相場に使う） */
async function saveSold(db: SupabaseClient, card: Card, list: (NormalizedListing & { converted: boolean })[], firstScan: boolean) {
  const now = new Date().toISOString();
  const { data: existingRows, error } = await db
    .from("listings")
    .select("id, external_id, status, status_changed_at")
    .eq("card_id", card.id)
    .eq("site", "mercari");
  if (error) throw new Error(`出品を読めませんでした: ${error.message}`);
  const existing = new Map((existingRows ?? []).map((r) => [r.external_id as string, r]));
  let created = 0;
  for (const l of uniqueByExternalId(list)) {
    const old = existing.get(l.external_id);
    if (old?.status === "sold") continue; // 記録済み
    const at = soldAt(old, firstScan, now);
    if (old) {
      await db.from("listings").update({ status: "sold", status_changed_at: at, price: l.price, last_seen_at: now }).eq("id", old.id);
      continue;
    }
    const { converted: _c, ...row } = l;
    void _c;
    const { error: e } = await db.from("listings").insert({
      ...row, user_id: card.user_id, game_id: card.game_id, card_id: card.id, site: "mercari", status: "sold", status_changed_at: at,
    });
    if (e?.code === "23505") continue;
    if (e) throw new Error(`売れた出品を保存できませんでした: ${e.message}`);
    created++;
  }
  return created;
}

/** 読んだ出品をカードごとに振り分ける */
function matchItems(items: RawMercariItem[], candidates: Card[], rules: MatchRules, usdJpy: number | null, markup: number) {
  const matched = new Map<string, (NormalizedListing & { converted: boolean })[]>();
  for (const raw of items) {
    const n = normalizeMercariItem(raw, usdJpy, markup, true);
    if (!n) continue;
    const r = matchTitle(n.title, candidates, rules);
    if (r.matched) matched.set(r.cardId, [...(matched.get(r.cardId) ?? []), n]);
  }
  return matched;
}

async function runForUser(db: SupabaseClient, userId: string, gameId: string, cards: Card[]) {
  const settings = await loadSettingsMap(db, userId, gameId);
  const search = settings.get("mercari.search") as MercariSearchSettings | undefined;
  if (!search) throw new Error("設定「mercari.search」がありません");
  if (!search.enabled) {
    console.log("メルカリの取得は設定でオフになっています");
    return "success" as const;
  }
  const rules: MatchRules = {
    globalExcludeKeywords: settings.get("match.exclude_keywords") as string[],
    variantAliases: settings.get("match.variant_aliases") as Record<string, string[]>,
    variantPriority: settings.get("match.variant_priority") as string[],
  };
  const waitMs = Math.max(MIN_WAIT_SECONDS, search.wait_seconds) * 1000;
  // 海外から見ると US$ 表示になるため、円に戻すレート（一番新しい USD→JPY）
  const { data: fxRow } = await db.from("fx_rates").select("rate").eq("base", "USD").eq("quote", "JPY").order("date", { ascending: false }).limit(1).maybeSingle();
  const usdJpy = fxRow ? Number(fxRow.rate) : null;

  // カード番号ごとにまとめ、今回の順番の番号だけ見る
  const groups = new Map<string, Card[]>();
  for (const c of cards) groups.set(c.card_number, [...(groups.get(c.card_number) ?? []), c]);
  const numbers = [...groups.keys()].sort();
  const now = new Date();
  const targets = numbers.filter((n, i) => ALL || ONLY_CARD || inRotation(i, now, search.rotation_hours));
  console.log(`メルカリ: 今回 ${targets.length} / ${numbers.length} 番号を確認します（${search.rotation_hours}時間で1周）`);

  let runId: number | null = null;
  if (!DRY_RUN) {
    const { data, error } = await db.from("fetch_runs").insert({ user_id: userId, game_id: gameId, site: "mercari" }).select("id").single();
    if (error) throw new Error(`実行記録を作れませんでした: ${error.message}`);
    runId = data.id;
  }

  const stats = { cards: 0, found: 0, created: 0, pages: 0, sold: 0 };
  // 売り切れ検索を一度でも行ったカード番号（初回に見つけた売り切れは売れた日が分からないので相場に使わない）
  const soldBaseline = { ...((settings.get("mercari.sold_baseline") as Record<string, string> | undefined) ?? {}) };
  let status: "success" | "error" | "blocked" = "success";
  let message: string | null = null;
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ locale: "ja-JP" });
    for (const [i, cardNumber] of targets.entries()) {
      if (i > 0) await sleep(waitMs);
      const candidates = groups.get(cardNumber)!;
      const { items, reachedEnd } = await readSearch(page, buildSearchUrl(cardNumber, search), search.max_items);
      stats.pages++;
      stats.cards += candidates.length;

      const matched = new Map<string, (NormalizedListing & { converted: boolean })[]>();
      const rejected: Record<string, number> = {};
      let seen: { min: number; max: number } | null = null;
      for (const raw of items) {
        const n = normalizeMercariItem(raw, usdJpy, search.usd_markup_pct ?? 0);
        if (!n) continue;
        seen = seen ? { min: Math.min(seen.min, n.price), max: Math.max(seen.max, n.price) } : { min: n.price, max: n.price };
        const r = matchTitle(n.title, candidates, rules);
        if (!r.matched) {
          rejected[r.reason] = (rejected[r.reason] ?? 0) + 1;
          continue;
        }
        matched.set(r.cardId, [...(matched.get(r.cardId) ?? []), n]);
      }
      if (items.length > 0 && seen === null) {
        // 1件も読めない = ページの形や表示（通貨など）が想定と違う。黙って0件にせず止める
        console.error("読み取れなかった例:", JSON.stringify(items.slice(0, 3)));
        throw new Error(`${cardNumber}: 出品は ${items.length}件ありましたが、価格を読み取れませんでした（ページの表示が変わった可能性）`);
      }
      const summary = candidates.map((c) => `${c.variant}: ${matched.get(c.id)?.length ?? 0}件`).join(" / ");
      console.log(`${cardNumber}  読んだ ${items.length}件 → ${summary}  （対象外: ${JSON.stringify(rejected)}）`);
      if (DRY_RUN) {
        for (const [cardId, list] of matched) {
          const c = candidates.find((x) => x.id === cardId)!;
          for (const l of list.slice(0, 5)) console.log(`   [${c.variant}] ¥${l.price}  ${l.title}`);
        }
        continue;
      }
      for (const card of candidates) {
        const list = matched.get(card.id) ?? [];
        stats.found += list.length;
        stats.created += await saveListings(db, card, list, seen, search.order, reachedEnd);
      }

      // 売り切れ（売れた価格）も読む。リクエストの間はあける
      if (search.sold_enabled !== false) {
        await sleep(waitMs);
        const sold = await readSearch(page, buildSearchUrl(cardNumber, search, "sold"), search.max_items);
        stats.pages++;
        const firstScan = !soldBaseline[cardNumber];
        const soldMatched = matchItems(sold.items, candidates, rules, usdJpy, search.usd_markup_pct ?? 0);
        let n = 0;
        for (const card of candidates) n += await saveSold(db, card, soldMatched.get(card.id) ?? [], firstScan);
        stats.sold += n;
        console.log(`   売り切れ: 読んだ ${sold.items.length}件 → 新しく記録 ${n}件${firstScan ? "（初回のため売れた日は不明扱い）" : ""}`);
        if (firstScan) {
          soldBaseline[cardNumber] = new Date().toISOString();
          await db.from("settings").upsert(
            { user_id: userId, game_id: gameId, key: "mercari.sold_baseline", value: soldBaseline,
              description: "メルカリの売り切れ検索を初めて行った日時（カード番号ごと・自動で記録）", needs_review: false },
            { onConflict: "user_id,game_id,key" },
          );
        }
      }
    }
  } catch (e) {
    status = e instanceof BlockedError ? "blocked" : "error";
    message = (e instanceof Error ? e.message : String(e)).slice(0, 1000);
    console.error(status === "blocked" ? `ブロックの疑いがあるため止めました: ${message}` : `取得を中止しました: ${message}`);
    if (!DRY_RUN) {
      const head = status === "blocked" ? "メルカリでアクセス制限の疑いがあるため、取得を止めました（回避はしません）。しばらく様子を見ます。" : "メルカリの取得を中止しました。";
      await sendAlert(db, userId, gameId, `${head}\n${message.slice(0, 300)}`);
    }
  } finally {
    await browser.close();
  }

  if (runId !== null) {
    await db
      .from("fetch_runs")
      .update({
        finished_at: new Date().toISOString(),
        status,
        cards_checked: stats.cards,
        listings_found: stats.found,
        new_listings: stats.created,
        api_calls: stats.pages,
        message,
      })
      .eq("id", runId);
  }
  console.log(`完了: ${status}  ページ ${stats.pages} / カード ${stats.cards}枚 / 該当 ${stats.found}件 / 新規 ${stats.created}件 / 売れた記録 ${stats.sold}件`);
  return status;
}

async function main() {
  const db = createDb();
  let query = db
    .from("cards")
    .select("id, user_id, game_id, name, card_number, variant, grading_company, grade, search_keywords, exclude_keywords")
    .eq("is_active", true);
  if (ONLY_CARD) query = query.eq("card_number", ONLY_CARD);
  const { data: cards, error } = await query;
  if (error) throw new Error(`カードを読めませんでした: ${error.message}`);
  if (!cards?.length) {
    console.log("監視中のカードがありません");
    return;
  }
  const byOwner = new Map<string, Card[]>();
  for (const c of cards as Card[]) byOwner.set(`${c.user_id}|${c.game_id}`, [...(byOwner.get(`${c.user_id}|${c.game_id}`) ?? []), c]);
  let failed = false;
  for (const [key, list] of byOwner) {
    const [userId, gameId] = key.split("|");
    // ブロックのときは失敗扱いにしない（次の実行で様子を見る）。エラーのときだけ失敗にする
    if ((await runForUser(db, userId, gameId, list)) === "error") failed = true;
  }
  if (failed) process.exit(1);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
