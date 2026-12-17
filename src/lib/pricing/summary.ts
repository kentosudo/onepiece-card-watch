import { computeEffectivePrice, type EffectivePrice, type FxRates, type PricedListing } from "./effective";
import { addDays, dailyMinimums, judgeDeal, marketLevel, marketPrice, type DailyPrice, type DealRank, type MarketLevel } from "./market";
import type { CostSettings } from "./settings";

export type SummaryListing = PricedListing & { id: string; status: string; is_excluded: boolean };

export type ListingEvaluation = {
  effective: EffectivePrice;
  marketJpy: number | null; // この出品を除いた相場
  rank: DealRank;
  discountPct: number | null;
};

export type CardSummary = {
  cheapest: { listingId: string; totalJpy: number; site: string } | null;
  marketJpy: number | null; // 「これは別物」以外の全出品で見た相場
  daysUsed: number;
  level: MarketLevel | null;
  /** カードの中で一番お得な出品の判定 */
  bestRank: DealRank;
  bestDiscountPct: number | null;
  thresholdPct: number;
  /** 相場の決め方（lowest_now = 3サイトの今の最安値 / median = 日次最安値の中央値） */
  marketMode: "lowest_now" | "median";
};

/** カード1枚分の出品を評価する（実質支払額・自分を除いた相場・お得判定） */
export function evaluateCard(input: {
  listings: SummaryListing[];
  daily: DailyPrice[];
  excludedIds: ReadonlySet<string>;
  settings: CostSettings;
  fx: FxRates;
  thresholdPct: number | null;
  today: string;
  withLevel?: boolean;
}): { evaluations: Map<string, ListingEvaluation>; summary: CardSummary } {
  const rules = input.settings["deal.rules"];
  const thresholdPct = input.thresholdPct ?? rules.default_threshold_pct;
  const evaluations = new Map<string, ListingEvaluation>();
  let cheapest: CardSummary["cheapest"] = null;
  let bestRank: DealRank = null;
  let bestDiscountPct: number | null = null;

  const lowestNow = rules.market_mode === "lowest_now";
  const priced = input.listings.map((l) => {
    const effective = computeEffectivePrice(l, input.fx, input.settings);
    const counted = l.status === "active" && !l.is_excluded && effective.totalJpy !== null;
    return { l, effective, counted };
  });
  // 「今の最安値」方式で相場に使える出品（販売中・別物でない・相場から外していない）
  const marketPool = priced.filter((p) => p.counted && !input.excludedIds.has(p.l.id));
  const lowestExcept = (id: string | null): number | null => {
    let min: number | null = null;
    for (const p of marketPool) if (p.l.id !== id && (min === null || p.effective.totalJpy! < min)) min = p.effective.totalJpy!;
    return min;
  };

  for (const { l, effective, counted } of priced) {
    const exclude = new Set(input.excludedIds);
    exclude.add(l.id);
    const m = lowestNow
      ? { priceJpy: lowestExcept(l.id) }
      : marketPrice(input.daily, input.today, { days: rules.market_days, minDays: rules.min_days, exclude });
    const deal = counted
      ? judgeDeal(effective.totalJpy!, m.priceJpy, thresholdPct, rules.great_multiplier)
      : { rank: null, discountPct: null };
    evaluations.set(l.id, { effective, marketJpy: m.priceJpy, ...deal });

    if (counted) {
      if (!cheapest || effective.totalJpy! < cheapest.totalJpy) {
        cheapest = { listingId: l.id, totalJpy: effective.totalJpy!, site: l.site };
      }
      if (deal.discountPct !== null && (bestDiscountPct === null || deal.discountPct > bestDiscountPct)) {
        bestDiscountPct = deal.discountPct;
        bestRank = deal.rank;
      }
    }
  }

  const overall = lowestNow
    ? { priceJpy: lowestExcept(null), daysUsed: 0 }
    : marketPrice(input.daily, input.today, {
        days: rules.market_days,
        minDays: rules.min_days,
        exclude: input.excludedIds,
      });
  const level = input.withLevel
    ? marketLevel(input.daily, input.today, {
        marketDays: rules.market_days,
        minDays: rules.min_days,
        levelDays: rules.level_days,
        changeDays: rules.change_days,
        exclude: input.excludedIds,
      })
    : null;

  return {
    evaluations,
    summary: { cheapest, marketJpy: overall.priceJpy, daysUsed: overall.daysUsed, level, bestRank, bestDiscountPct, thresholdPct, marketMode: rules.market_mode },
  };
}

/** グラフ用: 日ごとの最安値（データのない日は null） */
export function dailySeries(
  daily: DailyPrice[],
  excludedIds: ReadonlySet<string>,
  today: string,
  days: number,
): { date: string; minJpy: number | null }[] {
  const mins = dailyMinimums(daily, excludedIds);
  const out: { date: string; minJpy: number | null }[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const date = addDays(today, -i);
    out.push({ date, minJpy: mins.get(date) ?? null });
  }
  return out;
}
