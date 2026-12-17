/**
 * eBay から監視カードの出品を集めて DB に保存する。
 * GitHub Actions（フェーズ5）や手元から実行する:
 *   npm run fetch:ebay                  … 全カード
 *   npm run fetch:ebay -- --card OP05-119 … 1つのカード番号だけ
 *   npm run fetch:ebay -- --dry-run      … DB に書かずに結果だけ表示
 *
 * 必要な環境変数: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY, EBAY_CLIENT_ID, EBAY_CLIENT_SECRET
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { EbayClient, EbayError, type EbayItemSummary } from "../src/lib/ebay/client";
import { normalizeEbayItem, type NormalizedListing } from "../src/lib/ebay/normalize";
import { matchTitle, type MatchCard, type MatchRules } from "../src/lib/matching/title";
import { sendAlert } from "./lib/common";

type Card = MatchCard & { user_id: string; game_id: string; name: string };
type SearchSettings = {
  marketplace: string;
  delivery_country: string;
  buying_options: string[];
  page_size: number;
  max_pages: number;
  query_template?: string;
};
type ExistingListing = {
  id: string;
  card_id: string;
  external_id: string;
  price: number;
  shipping_cost: number | null;
  import_charges: number | null;
  status: string;
};

const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const ONLY_CARD = args.includes("--card") ? args[args.indexOf("--card") + 1]?.toUpperCase() : null;

function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) {
    console.error(`環境変数 ${name} がありません（.env.local または GitHub Secrets に設定してください）`);
    process.exit(1);
  }
  return v;
}

async function loadSettings(db: SupabaseClient, userId: string, gameId: string) {
  const { data, error } = await db.from("settings").select("key, value").eq("user_id", userId).eq("game_id", gameId);
  if (error) throw new Error(`設定を読めませんでした: ${error.message}`);
  const map = new Map((data ?? []).map((r) => [r.key as string, r.value as unknown]));
  const need = <T>(key: string): T => {
    if (!map.has(key)) throw new Error(`設定「${key}」がありません`);
    return map.get(key) as T;
  };
  const rules: MatchRules = {
    globalExcludeKeywords: need<string[]>("match.exclude_keywords"),
    variantAliases: need<Record<string, string[]>>("match.variant_aliases"),
    variantPriority: need<string[]>("match.variant_priority"),
  };
  return { rules, search: need<SearchSettings>("ebay.search") };
}

async function runForUser(db: SupabaseClient, userId: string, gameId: string, cards: Card[]) {
  const { rules, search } = await loadSettings(db, userId, gameId);
  const ebay = new EbayClient({
    clientId: requireEnv("EBAY_CLIENT_ID"),
    clientSecret: requireEnv("EBAY_CLIENT_SECRET"),
    marketplace: search.marketplace,
    deliveryCountry: search.delivery_country,
    delayMs: 300,
  });

  let runId: number | null = null;
  if (!DRY_RUN) {
    const { data, error } = await db
      .from("fetch_runs")
      .insert({ user_id: userId, game_id: gameId, site: "ebay" })
      .select("id")
      .single();
    if (error) throw new Error(`実行記録を作れませんでした: ${error.message}`);
    runId = data.id;
  }

  const groups = new Map<string, Card[]>();
  for (const c of cards) groups.set(c.card_number, [...(groups.get(c.card_number) ?? []), c]);

  const stats = { cards: 0, found: 0, created: 0 };
  let status: "success" | "partial" | "error" = "success";
  let message: string | null = null;

  try {
    for (const [cardNumber, candidates] of groups) {
      const q = (search.query_template ?? "{card_number} PSA").replace("{card_number}", cardNumber);
      const items: EbayItemSummary[] = [];
      let complete = true;
      for (let page = 0; page < search.max_pages; page++) {
        const res = await ebay.search(q, {
          buyingOptions: search.buying_options,
          limit: search.page_size,
          offset: page * search.page_size,
        });
        items.push(...(res.itemSummaries ?? []));
        if (!res.next) break;
        if (page === search.max_pages - 1) complete = false; // まだ続きがある
      }
      stats.cards += candidates.length;

      // カードごとに当てはまる出品を振り分ける
      const matched = new Map<string, NormalizedListing[]>();
      const rejected: Record<string, number> = {};
      for (const item of items) {
        const r = matchTitle(item.title, candidates, rules);
        if (!r.matched) {
          rejected[r.reason] = (rejected[r.reason] ?? 0) + 1;
          continue;
        }
        const n = normalizeEbayItem(item);
        if (!n) continue;
        matched.set(r.cardId, [...(matched.get(r.cardId) ?? []), n]);
      }

      const summary = candidates
        .map((c) => `${c.variant}: ${matched.get(c.id)?.length ?? 0}件`)
        .join(" / ");
      console.log(`${cardNumber}  検索 ${items.length}件 → ${summary}  （対象外: ${JSON.stringify(rejected)}）`);
      if (DRY_RUN) {
        for (const [cardId, list] of matched) {
          const c = candidates.find((x) => x.id === cardId)!;
          for (const l of list.slice(0, 5)) {
            console.log(`   [${c.variant}] ${l.price} ${l.currency} + 送料 ${l.shipping_cost ?? "?"}  ${l.title}`);
          }
        }
        continue;
      }

      for (const card of candidates) {
        const list = matched.get(card.id) ?? [];
        stats.found += list.length;
        stats.created += await saveListings(db, ebay, card, list, complete);
      }
    }
  } catch (e) {
    status = "error";
    message =
      e instanceof EbayError
        ? `${e.message} ${e.body ?? ""}`.slice(0, 1000)
        : e instanceof Error
          ? e.message
          : String(e);
    console.error("取得を中止しました:", message);
    if (!DRY_RUN) {
      const hint =
        e instanceof EbayError && (e.status === 401 || e.status === 403)
          ? "（キーが正しくないか、利用が許可されていない可能性があります）"
          : e instanceof EbayError && e.status === 429
            ? "（呼び出し回数の上限に達した可能性があります）"
            : "";
      await sendAlert(db, userId, gameId, `eBay の取得を中止しました${hint}\n${(message ?? "").slice(0, 300)}`);
    }
  }

  if (!DRY_RUN && runId !== null) {
    await db
      .from("fetch_runs")
      .update({
        finished_at: new Date().toISOString(),
        status,
        cards_checked: stats.cards,
        listings_found: stats.found,
        new_listings: stats.created,
        api_calls: ebay.calls,
        message,
      })
      .eq("id", runId);
  }
  console.log(
    `完了: ${status}  カード ${stats.cards}枚 / 該当 ${stats.found}件 / 新規 ${stats.created}件 / eBay API ${ebay.calls}回`,
  );
  return status;
}

/** 1枚分の出品を保存し、新しく見つかった件数を返す */
async function saveListings(
  db: SupabaseClient,
  ebay: EbayClient,
  card: Card,
  list: NormalizedListing[],
  searchComplete: boolean,
): Promise<number> {
  const now = new Date().toISOString();
  const { data: existingRows, error } = await db
    .from("listings")
    .select("id, card_id, external_id, price, shipping_cost, import_charges, status")
    .eq("card_id", card.id)
    .eq("site", "ebay");
  if (error) throw new Error(`出品を読めませんでした: ${error.message}`);
  const existing = new Map((existingRows as ExistingListing[]).map((r) => [r.external_id, r]));

  let created = 0;
  const seen = new Set<string>();
  for (const l of list) {
    seen.add(l.external_id);
    const old = existing.get(l.external_id);
    if (!old) {
      // 新しい出品: 詳細から輸入関税（あれば）を取る
      const detail = await ebay.getItem(l.external_id);
      const full = detail ? (normalizeEbayItem(detail) ?? l) : l;
      const row = { ...full, user_id: card.user_id, game_id: card.game_id, card_id: card.id, site: "ebay" };
      const { data, error: e } = await db.from("listings").insert(row).select("id").single();
      if (e) throw new Error(`出品を保存できませんでした: ${e.message}`);
      await db.from("listing_prices").insert({
        listing_id: data.id,
        user_id: card.user_id,
        price: full.price,
        currency: full.currency,
        shipping_cost: full.shipping_cost,
        import_charges: full.import_charges,
      });
      created++;
      continue;
    }
    const priceChanged = Number(old.price) !== l.price || Number(old.shipping_cost ?? -1) !== (l.shipping_cost ?? -1);
    const update: Record<string, unknown> = {
      title: l.title,
      url: l.url,
      image_url: l.image_url,
      price: l.price,
      currency: l.currency,
      shipping_cost: l.shipping_cost,
      shipping_currency: l.shipping_currency,
      shipping_type: l.shipping_type,
      last_seen_at: now,
    };
    if (old.status !== "active") Object.assign(update, { status: "active", status_changed_at: now });
    if (priceChanged) {
      update.price_changed_at = now;
      await db.from("listing_prices").insert({
        listing_id: old.id,
        user_id: card.user_id,
        price: l.price,
        currency: l.currency,
        shipping_cost: l.shipping_cost,
        import_charges: old.import_charges,
      });
    }
    await db.from("listings").update(update).eq("id", old.id);
  }

  // 検索に出なくなった出品: 詳細を見て「売り切れ」か「削除」かを判断する
  if (searchComplete) {
    for (const old of existing.values()) {
      if (old.status !== "active" || seen.has(old.external_id)) continue;
      const detail = await ebay.getItem(old.external_id);
      const availability = detail?.estimatedAvailabilities?.[0]?.estimatedAvailabilityStatus;
      const newStatus = !detail ? "removed" : availability === "OUT_OF_STOCK" ? "sold" : null;
      if (newStatus) {
        await db.from("listings").update({ status: newStatus, status_changed_at: now }).eq("id", old.id);
      }
    }
  }
  return created;
}

async function main() {
  const db = createClient(requireEnv("NEXT_PUBLIC_SUPABASE_URL"), requireEnv("SUPABASE_SECRET_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let query = db
    .from("cards")
    .select("id, user_id, game_id, name, card_number, variant, grading_company, grade, search_keywords, exclude_keywords")
    .eq("is_active", true);
  if (ONLY_CARD) query = query.eq("card_number", ONLY_CARD);
  const { data: cards, error } = await query;
  if (error) throw new Error(`カードを読めませんでした: ${error.message}`);
  if (!cards || cards.length === 0) {
    console.log("監視中のカードがありません");
    return;
  }

  // ユーザー・ゲームごとに実行（いまは Kento 1人・ワンピースのみ）
  const byOwner = new Map<string, Card[]>();
  for (const c of cards as Card[]) {
    const key = `${c.user_id}|${c.game_id}`;
    byOwner.set(key, [...(byOwner.get(key) ?? []), c]);
  }
  let failed = false;
  for (const [key, list] of byOwner) {
    const [userId, gameId] = key.split("|");
    const status = await runForUser(db, userId, gameId, list);
    if (status === "error") failed = true;
  }
  if (failed) process.exit(1);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
