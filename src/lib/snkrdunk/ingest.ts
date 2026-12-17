/**
 * スニダンのお知らせメールを出品として保存し、今日の価格を記録して、お得なら LINE で知らせる。
 * 呼び出し元: /api/snkrdunk/mail（Gmail 側の自動処理から送られてくる）
 */
import { createHash, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { hasCardNumber, matchTitle, type MatchCard, type MatchRules } from "../matching/title";
import { runNotifyForUser, latestFx, loadSettingsMap, type NotifyCard } from "../notify/run";
import { computeEffectivePrice } from "../pricing/effective";
import { toJstDate } from "../pricing/market";
import { parseCostSettings } from "../pricing/settings";
import { parseSnkrdunkMail, snkrdunkDisplayName } from "./mail";

export type IncomingMail = { id: string; subject: string; body: string; date?: string };
export type MailResult = { id: string; result: "saved" | "updated" | "skipped"; reason?: string; card?: string; priceJpy?: number };

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/** 受け取ったトークンが設定「snkrdunk.mail」の token_sha256 と同じ人を探す */
export async function findOwnerByToken(db: SupabaseClient, token: string): Promise<{ userId: string; gameId: string } | null> {
  if (!token || token.length < 20) return null;
  const want = Buffer.from(sha256(token));
  const { data } = await db.from("settings").select("user_id, game_id, value").eq("key", "snkrdunk.mail");
  for (const r of data ?? []) {
    const v = r.value as { enabled?: boolean; token_sha256?: string };
    if (!v?.enabled || !v.token_sha256) continue;
    const have = Buffer.from(v.token_sha256);
    if (have.length === want.length && timingSafeEqual(have, want)) return { userId: r.user_id, gameId: r.game_id };
  }
  return null;
}

type CardRow = MatchCard & NotifyCard & { is_active: boolean };

export async function ingestSnkrdunkMails(
  db: SupabaseClient,
  owner: { userId: string; gameId: string },
  mails: IncomingMail[],
  opts: { lineToken?: string; appUrl: string },
): Promise<{ results: MailResult[]; notified: number }> {
  const { userId, gameId } = owner;
  const settings = await loadSettingsMap(db, userId, gameId);
  const rules: MatchRules = {
    globalExcludeKeywords: (settings.get("match.exclude_keywords") as string[]) ?? [],
    variantAliases: (settings.get("match.variant_aliases") as Record<string, string[]>) ?? {},
    variantPriority: (settings.get("match.variant_priority") as string[]) ?? [],
  };
  const cost = parseCostSettings([...settings].map(([key, value]) => ({ key, value })));
  const fx = await latestFx(db);
  const today = toJstDate(new Date());

  const { data: cardRows, error } = await db.from("cards")
    .select("id, user_id, game_id, name, card_number, variant, image_url, alert_threshold_pct, grading_company, grade, search_keywords, exclude_keywords, is_active")
    .eq("user_id", userId).eq("game_id", gameId).eq("is_active", true);
  if (error) throw new Error(`カードを読めませんでした: ${error.message}`);
  const cards = (cardRows ?? []) as CardRow[];

  const results: MailResult[] = [];
  let changed = 0;
  for (const m of mails) {
    const parsed = parseSnkrdunkMail(m.subject, m.body);
    if (!parsed) {
      results.push({ id: m.id, result: "skipped", reason: "お気に入りの出品・値下げのメールではない" });
      continue;
    }
    // 照合は「同じカード番号のカード」の中で行う（コミパラ・レッドなどバージョン違いを見分ける）
    const numbers = [...new Set(cards.map((c) => c.card_number))].filter((n) => hasCardNumber(parsed.title, n));
    const candidates = cards.filter((c) => c.card_number === numbers[0]);
    const match = numbers.length ? matchTitle(parsed.title, candidates, rules) : ({ matched: false, reason: "カード番号が監視リストにない" } as const);
    if (!match.matched) {
      results.push({ id: m.id, result: "skipped", reason: `監視中のカードと合わない（${match.reason}）`, priceJpy: parsed.priceJpy });
      continue;
    }
    const card = cards.find((c) => c.id === match.cardId)!;
    // カード名をスニダンの正式名称にそろえる
    const officialName = snkrdunkDisplayName(parsed.itemName);
    if (officialName && card.name !== officialName) {
      await db.from("cards").update({ name: officialName }).eq("id", card.id).eq("user_id", userId);
      card.name = officialName;
    }
    const now = new Date().toISOString();
    const seenAt = m.date && !Number.isNaN(Date.parse(m.date)) ? new Date(m.date).toISOString() : now;

    const { data: old } = await db.from("listings").select("id, price, status")
      .eq("user_id", userId).eq("card_id", card.id).eq("site", "snkrdunk").eq("external_id", parsed.externalId).maybeSingle();
    let listingId: string;
    if (!old) {
      const { data, error: e } = await db.from("listings").insert({
        user_id: userId, game_id: gameId, card_id: card.id, site: "snkrdunk", external_id: parsed.externalId,
        url: parsed.url, title: parsed.itemName + (parsed.condition ? ` ${parsed.condition}` : ""), price: parsed.priceJpy, currency: "JPY",
        item_country: "JP", first_seen_at: seenAt, last_seen_at: seenAt,
      }).select("id").single();
      if (e) {
        results.push({ id: m.id, result: "skipped", reason: `保存できませんでした: ${e.message}` });
        continue;
      }
      listingId = data.id;
      await db.from("listing_prices").insert({ listing_id: listingId, user_id: userId, price: parsed.priceJpy, currency: "JPY" });
      results.push({ id: m.id, result: "saved", card: card.card_number, priceJpy: parsed.priceJpy });
    } else {
      listingId = old.id;
      // スニダンはメールの届いた時刻を「最後に見た時刻」にする（古いメールを新しい出品と間違えないため）
      const update: Record<string, unknown> = { last_seen_at: seenAt };
      if (old.status !== "active") Object.assign(update, { status: "active", status_changed_at: now });
      if (Number(old.price) !== parsed.priceJpy) {
        Object.assign(update, { price: parsed.priceJpy, price_changed_at: now });
        await db.from("listing_prices").insert({ listing_id: listingId, user_id: userId, price: parsed.priceJpy, currency: "JPY" });
      }
      await db.from("listings").update(update).eq("id", listingId);
      results.push({ id: m.id, result: "updated", card: card.card_number, priceJpy: parsed.priceJpy });
    }
    changed++;

    // 今日の価格（実質支払額）を記録（同じ日は安いほうを残す）
    const eff = computeEffectivePrice(
      { site: "snkrdunk", price: parsed.priceJpy, currency: "JPY", shipping_cost: null, shipping_currency: null, import_charges: null, import_charges_currency: null },
      fx, cost,
    );
    if (eff.totalJpy !== null) {
      const { data: prev } = await db.from("listing_daily_prices").select("total_jpy").eq("listing_id", listingId).eq("date", today).maybeSingle();
      const total = prev ? Math.min(prev.total_jpy, eff.totalJpy) : eff.totalJpy;
      await db.from("listing_daily_prices").upsert(
        { listing_id: listingId, date: today, user_id: userId, game_id: gameId, card_id: card.id, site: "snkrdunk", total_jpy: total, updated_at: now },
        { onConflict: "listing_id,date" },
      );
    }
  }

  // 取得の記録（ウォッチリストの「スニダン: 取得OK」表示に使う）
  if (mails.length) {
    await db.from("fetch_runs").insert({
      user_id: userId, game_id: gameId, site: "snkrdunk", status: "success", finished_at: new Date().toISOString(),
      listings_found: results.filter((r) => r.result !== "skipped").length, new_listings: results.filter((r) => r.result === "saved").length,
      message: "お知らせメールから取り込み",
    });
  }

  let notified = 0;
  if (changed) {
    const r = await runNotifyForUser(db, userId, gameId, cards, { token: opts.lineToken, appUrl: opts.appUrl, log: () => {} });
    notified = r.sent;
  }
  return { results, notified };
}
