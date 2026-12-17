/** ポートフォリオの今日の評価額を記録する（record:daily から呼ぶ） */
import { activeOrRecentSoldFilter } from "../../src/lib/listings/filters";
import type { SupabaseClient } from "@supabase/supabase-js";
import { parseSellSettings, SELL_SETTING_KEYS, summarize, valueHolding, type Holding } from "../../src/lib/portfolio/calc";
import type { FxRates } from "../../src/lib/pricing/effective";
import { addDays } from "../../src/lib/pricing/market";
import { parseCostSettings, COST_SETTING_KEYS } from "../../src/lib/pricing/settings";
import { evaluateCard, type SummaryListing } from "../../src/lib/pricing/summary";

export async function recordPortfolioSnapshots(db: SupabaseClient, fx: FxRates, today: string, dryRun: boolean) {
  const { data: holdings, error } = await db
    .from("holdings")
    .select("id, user_id, game_id, card_id, quantity, purchase_price_jpy, status, sold_price_jpy, sold_fees_jpy, sold_site")
    .eq("status", "holding")
    .limit(5000);
  if (error) throw new Error(`所有カードを読めませんでした: ${error.message}`);
  const groups = new Map<string, (Holding & { user_id: string; game_id: string })[]>();
  for (const h of holdings ?? []) groups.set(`${h.user_id}|${h.game_id}`, [...(groups.get(`${h.user_id}|${h.game_id}`) ?? []), h]);

  for (const [k, list] of groups) {
    const [userId, gameId] = k.split("|");
    const { data: settingRows } = await db
      .from("settings")
      .select("key, value")
      .eq("user_id", userId)
      .eq("game_id", gameId)
      .in("key", [...COST_SETTING_KEYS, ...SELL_SETTING_KEYS]);
    const cost = parseCostSettings(settingRows ?? []);
    const sell = parseSellSettings(settingRows ?? []);
    const cardIds = [...new Set(list.map((h) => h.card_id))];

    const [{ data: listings }, { data: daily }, { data: excludedRows }] = await Promise.all([
      db.from("listings")
        .select("id, card_id, site, price, currency, shipping_cost, shipping_currency, import_charges, import_charges_currency, status, is_excluded, status_changed_at")
        .or(activeOrRecentSoldFilter()).in("card_id", cardIds).limit(5000),
      db.from("listing_daily_prices").select("listing_id, card_id, date, total_jpy")
        .in("card_id", cardIds).gte("date", addDays(today, -(cost["deal.rules"].market_days - 1))).limit(20000),
      db.from("listings").select("id").eq("is_excluded", true).in("card_id", cardIds).limit(5000),
    ]);
    const excluded = new Set((excludedRows ?? []).map((r) => r.id as string));

    const rows = list.map((h) => {
      const { summary } = evaluateCard({
        listings: ((listings ?? []) as (SummaryListing & { card_id: string })[]).filter((l) => l.card_id === h.card_id),
        daily: (daily ?? []).filter((d) => d.card_id === h.card_id).map((d) => ({ listingId: d.listing_id, date: d.date, totalJpy: d.total_jpy })),
        excludedIds: excluded,
        settings: cost,
        fx,
        thresholdPct: null,
        today,
      });
      return { holding: h, valuation: valueHolding(h, summary.marketJpy, sell) };
    });
    const s = summarize(rows);
    const snap = {
      user_id: userId, game_id: gameId, date: today, item_count: s.holdingCount, cost_jpy: s.costJpy,
      value_jpy: s.valueJpy, net_jpy: s.netJpy, valued_count: s.valuedCount, updated_at: new Date().toISOString(),
    };
    console.log(`ポートフォリオ: ${s.holdingCount}枚（評価できた ${s.valuedCount}枚）評価額 ¥${s.valueJpy} / 取得額 ¥${s.costJpy}`);
    if (!dryRun) {
      const { error: e } = await db.from("portfolio_snapshots").upsert(snap, { onConflict: "user_id,game_id,date" });
      if (e) throw new Error(`評価額を記録できませんでした: ${e.message}`);
    }
  }
}
