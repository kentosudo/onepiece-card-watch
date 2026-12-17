/**
 * お得な出品を LINE で知らせる（1回の実行で最大1通・カルーセルにまとめる）。各取得 → record:daily のあとに動かす。
 *   npm run notify            … 条件を満たせば送る
 *   npm run notify -- --dry-run … 送らずに、送る予定の内容だけ表示
 * 必要な環境変数: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY, LINE_CHANNEL_ACCESS_TOKEN
 * 任意: APP_URL（通知のリンク先。既定は本番URL）, LINE_TO_USER_ID（Webhook で登録していない場合の送り先）
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { buildDealMessage, type DealMessageItem } from "../src/lib/notify/flex";
import { pushLine } from "../src/lib/notify/line";
import {
  jstDayAndMonthStart,
  notifySettingsSchema,
  selectNotifications,
  type DealCandidate,
  type PastNotification,
} from "../src/lib/notify/select";
import { addDays, toJstDate, type DailyPrice } from "../src/lib/pricing/market";
import { parseCostSettings } from "../src/lib/pricing/settings";
import { evaluateCard, type SummaryListing } from "../src/lib/pricing/summary";
import { createDb, lineRecipient, loadSettingsMap } from "./lib/common";

const DRY_RUN = process.argv.includes("--dry-run");
const APP_URL = (process.env.APP_URL || "https://onepiece-card-watch.vercel.app").replace(/\/$/, "");
const SITE_NAMES: Record<string, string> = { ebay: "eBay", mercari: "メルカリ", snkrdunk: "スニダン" };

type Card = { id: string; user_id: string; game_id: string; name: string; card_number: string; variant: string; image_url: string | null; alert_threshold_pct: number | null };
type ListingRow = SummaryListing & { card_id: string; url: string; image_url: string | null };

async function latestFx(db: SupabaseClient) {
  const { data } = await db.from("fx_rates").select("date, base, rate").eq("quote", "JPY").order("date", { ascending: false }).limit(100);
  const fx: Record<string, number> = {};
  for (const r of data ?? []) if (!(r.base in fx)) fx[r.base] = Number(r.rate);
  return fx;
}

async function selectAll<T>(build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let page = 0; page < 50; page++) {
    const { data, error } = await build(page * 1000, page * 1000 + 999);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

async function runForUser(db: SupabaseClient, userId: string, gameId: string, cards: Card[]) {
  const settingsMap = await loadSettingsMap(db, userId, gameId);
  const cost = parseCostSettings([...settingsMap].map(([key, value]) => ({ key, value })));
  const notify = notifySettingsSchema.safeParse(settingsMap.get("notify.line"));
  if (!notify.success) throw new Error("設定「notify.line」が見つからないか、形が正しくありません");
  const now = new Date();
  const today = toJstDate(now);
  const fx = await latestFx(db);
  const rules = cost["deal.rules"];

  const listings = await selectAll<ListingRow>((a, b) =>
    db.from("listings")
      .select("id, card_id, site, url, image_url, price, currency, shipping_cost, shipping_currency, import_charges, import_charges_currency, status, is_excluded")
      .eq("user_id", userId).eq("game_id", gameId).eq("status", "active").order("id").range(a, b),
  );
  const daily = await selectAll<{ listing_id: string; card_id: string; date: string; total_jpy: number }>((a, b) =>
    db.from("listing_daily_prices").select("listing_id, card_id, date, total_jpy")
      .eq("user_id", userId).gte("date", addDays(today, -(rules.market_days - 1))).order("date").order("listing_id").range(a, b),
  );
  const { data: excludedRows } = await db.from("listings").select("id").eq("user_id", userId).eq("is_excluded", true).limit(5000);
  const excluded = new Set((excludedRows ?? []).map((r) => r.id as string));

  // お得な出品を集める
  const candidates: (DealCandidate & { item: DealMessageItem })[] = [];
  for (const card of cards) {
    const cardListings = listings.filter((l) => l.card_id === card.id);
    if (!cardListings.length) continue;
    const cardDaily: DailyPrice[] = daily.filter((d) => d.card_id === card.id).map((d) => ({ listingId: d.listing_id, date: d.date, totalJpy: d.total_jpy }));
    const { evaluations } = evaluateCard({ listings: cardListings, daily: cardDaily, excludedIds: excluded, settings: cost, fx, thresholdPct: card.alert_threshold_pct, today });
    for (const l of cardListings) {
      const ev = evaluations.get(l.id);
      if (!ev?.rank || ev.effective.totalJpy === null || ev.marketJpy === null || ev.discountPct === null) continue;
      candidates.push({
        listingId: l.id, cardId: card.id, rank: ev.rank, totalJpy: ev.effective.totalJpy, marketJpy: ev.marketJpy, discountPct: ev.discountPct,
        item: {
          cardName: card.name, cardNumber: card.card_number, variant: card.variant, site: SITE_NAMES[l.site] ?? l.site,
          rank: ev.rank, totalJpy: ev.effective.totalJpy, marketJpy: ev.marketJpy, discountPct: ev.discountPct,
          listingUrl: l.url, appUrl: `${APP_URL}/cards/${card.id}`, imageUrl: l.image_url ?? card.image_url,
        },
      });
    }
  }

  // 通知済み・今日/今月の通数
  const { data: hist } = await db.from("notified_listings").select("listing_id, rank, total_jpy")
    .eq("user_id", userId).gte("notified_at", new Date(Date.now() - 90 * 86400e3).toISOString())
    .order("notified_at", { ascending: false }).limit(5000);
  const history: PastNotification[] = (hist ?? []).map((h) => ({ listingId: h.listing_id, rank: h.rank, totalJpy: h.total_jpy }));
  const { dayStart, monthStart } = jstDayAndMonthStart(now);
  const count = async (since: Date) => {
    const { count: c } = await db.from("line_messages").select("id", { count: "exact", head: true })
      .eq("user_id", userId).eq("status", "sent").gte("sent_at", since.toISOString());
    return c ?? 0;
  };
  const [sentToday, sentThisMonth] = await Promise.all([count(dayStart), count(monthStart)]);

  const decision = selectNotifications({ candidates, history, now, settings: notify.data, sentToday, sentThisMonth });
  console.log(`お得な出品 ${candidates.length}件 → 通知候補 ${decision.items.length}件（今日 ${sentToday}通・今月 ${sentThisMonth}通）`);
  if (!decision.send) {
    console.log(`送りません: ${decision.reason}`);
    return;
  }
  const items = decision.items.map((d) => candidates.find((c) => c.listingId === d.listingId)!);
  for (const i of items) console.log(`  ${i.item.site} ${i.item.cardNumber} 実質¥${i.totalJpy}（−${i.discountPct.toFixed(1)}%）`);
  if (DRY_RUN) return;

  const token = process.env.LINE_CHANNEL_ACCESS_TOKEN;
  const to = lineRecipient(settingsMap);
  if (!token || !to) {
    console.warn("LINE の設定（アクセストークン・送り先）がまだないため送りません");
    return;
  }

  let status: "sent" | "failed" = "sent";
  let summary = items.map((i) => `${i.item.cardNumber} −${Math.floor(i.discountPct)}%`).join(", ");
  try {
    await pushLine(token, to, [buildDealMessage(items.map((i) => i.item))]);
  } catch (e) {
    status = "failed";
    summary = e instanceof Error ? e.message : String(e);
    console.error(summary);
  }
  const { data: msg } = await db.from("line_messages")
    .insert({ user_id: userId, game_id: gameId, kind: "deal", status, item_count: items.length, summary: summary.slice(0, 500) })
    .select("id").single();
  if (status === "sent") {
    await db.from("notified_listings").insert(items.map((i) => ({
      user_id: userId, game_id: gameId, listing_id: i.listingId, card_id: i.cardId, line_message_id: msg?.id ?? null,
      rank: i.rank, total_jpy: i.totalJpy, market_jpy: i.marketJpy, discount_pct: Math.round(i.discountPct * 100) / 100,
    })));
    console.log(`LINE に ${items.length}件を送りました`);
  } else {
    process.exitCode = 1;
  }
}

async function main() {
  const db = createDb();
  const { data: cards, error } = await db.from("cards")
    .select("id, user_id, game_id, name, card_number, variant, image_url, alert_threshold_pct").eq("is_active", true);
  if (error) throw new Error(`カードを読めませんでした: ${error.message}`);
  const owners = new Map<string, Card[]>();
  for (const c of (cards ?? []) as Card[]) owners.set(`${c.user_id}|${c.game_id}`, [...(owners.get(`${c.user_id}|${c.game_id}`) ?? []), c]);
  for (const [k, list] of owners) {
    const [userId, gameId] = k.split("|");
    await runForUser(db, userId, gameId, list);
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
