import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { listActiveListings } from "@/lib/listings/queries";
import { loadDailyPrices, loadExcludedListingIds, loadPricingContext } from "@/lib/pricing/queries";
import { evaluateCard } from "@/lib/pricing/summary";
import { parseSellSettings, SELL_SETTING_KEYS, summarize, valueHolding, type Holding, type HoldingValuation, type PortfolioSummary, type SellSettings } from "./calc";

export type HoldingRow = Holding & {
  purchase_date: string | null;
  purchase_site: string | null;
  cert_number: string | null;
  memo: string | null;
  sold_date: string | null;
  created_at: string;
  card: { id: string; name: string; card_number: string; variant: string; image_url: string | null };
};

export type PortfolioRow = { holding: HoldingRow; valuation: HoldingValuation; marketJpy: number | null };

export type Portfolio = {
  rows: PortfolioRow[];
  summary: PortfolioSummary;
  sell: SellSettings | null;
  error: string | null;
  snapshots: { date: string; value_jpy: number; cost_jpy: number; net_jpy: number }[];
};

const HOLDING_COLUMNS =
  "id, card_id, quantity, purchase_price_jpy, purchase_date, purchase_site, cert_number, memo, status, sold_price_jpy, sold_fees_jpy, sold_date, sold_site, created_at, card:cards(id, name, card_number, variant, image_url)";

/** 所有カードと、相場から計算した評価・損益 */
export async function loadPortfolio(): Promise<Portfolio> {
  const supabase = await createClient();
  const [holdingsRes, sellRes, snapRes, ctx] = await Promise.all([
    supabase.from("holdings").select(HOLDING_COLUMNS).order("created_at", { ascending: false }),
    supabase.from("settings").select("key, value").in("key", SELL_SETTING_KEYS),
    supabase.from("portfolio_snapshots").select("date, value_jpy, cost_jpy, net_jpy").order("date").limit(400),
    loadPricingContext(),
  ]);
  if (holdingsRes.error) throw new Error("所有カードを読み込めませんでした");
  const holdings = (holdingsRes.data ?? []) as unknown as HoldingRow[];

  let sell: SellSettings | null = null;
  let error: string | null = ctx.settingsError;
  try {
    sell = parseSellSettings(sellRes.data ?? []);
  } catch (e) {
    error = e instanceof Error ? e.message : "売却の設定を読めませんでした";
  }

  // 所有中のカードの相場
  const market = new Map<string, number | null>();
  const cardIds = [...new Set(holdings.filter((h) => h.status === "holding").map((h) => h.card_id))];
  if (ctx.settings && cardIds.length) {
    const [listings, daily, excluded] = await Promise.all([
      listActiveListings(),
      loadDailyPrices({ days: ctx.settings["deal.rules"].market_days, today: ctx.today }),
      loadExcludedListingIds(),
    ]);
    for (const id of cardIds) {
      const { summary } = evaluateCard({
        listings: listings.filter((l) => l.card_id === id),
        daily: daily.filter((d) => d.cardId === id),
        excludedIds: excluded,
        settings: ctx.settings,
        fx: ctx.fx,
        thresholdPct: null,
        today: ctx.today,
      });
      market.set(id, summary.marketJpy);
    }
  }

  const rows: PortfolioRow[] = holdings.map((h) => {
    const marketJpy = market.get(h.card_id) ?? null;
    const valuation = sell
      ? valueHolding(h, marketJpy, sell)
      : { costJpy: h.purchase_price_jpy * h.quantity, valueJpy: null, netJpy: null, pnlJpy: null, pnlPct: null, realized: h.status === "sold" };
    return { holding: h, valuation, marketJpy };
  });

  return {
    rows,
    summary: summarize(rows),
    sell,
    error,
    snapshots: (snapRes.data ?? []).map((s) => ({ date: s.date, value_jpy: Number(s.value_jpy), cost_jpy: Number(s.cost_jpy), net_jpy: Number(s.net_jpy) })),
  };
}

export async function getHolding(id: string): Promise<HoldingRow> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("holdings").select(HOLDING_COLUMNS).eq("id", id).maybeSingle();
  if (error || !data) notFound();
  return data as unknown as HoldingRow;
}
