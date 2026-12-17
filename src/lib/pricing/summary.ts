import { computeEffectivePrice, type EffectivePrice, type FxRates, type PricedListing } from "./effective";
import { addDays, toJstDate, dailyMinimums, judgeDeal, marketLevel, marketPrice, type DailyPrice, type DealRank, type MarketLevel } from "./market";
import type { CostSettings } from "./settings";

export type SummaryListing = PricedListing & { id: string; status: string; is_excluded: boolean; status_changed_at?: string | null };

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
  /** 相場の決め方（設定） */
  marketMode: "sold_lowest" | "lowest_now" | "median";
  /** 実際に使った相場の出どころ（sold = 売れた価格 / lowest_now = 今の最安値 / median = 中央値） */
  marketSource: "sold" | "lowest_now" | "median";
  /** 相場に使った売れた価格の件数（sold のとき） */
  soldCount: number;
  /** 売れた価格を見る日数 */
  soldDays: number;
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

  // 売れた価格（直近 sold_days 日・別物と相場から外したものは除く）。日付が分からないものは使わない
  const soldFrom = addDays(input.today, -(rules.sold_days - 1));
  const sold = input.listings
    .filter((l) => l.status === "sold" && !l.is_excluded && !input.excludedIds.has(l.id) && l.status_changed_at)
    .filter((l) => toJstDate(new Date(l.status_changed_at!)) >= soldFrom)
    .map((l) => computeEffectivePrice(l, input.fx, input.settings).totalJpy)
    .filter((v): v is number => v !== null);
  const soldLowest = sold.length ? Math.min(...sold) : null;
  const useSold = rules.market_mode === "sold_lowest" && soldLowest !== null;
  const lowestNow = rules.market_mode === "lowest_now" || (rules.market_mode === "sold_lowest" && !useSold);
  const marketSource: CardSummary["marketSource"] = useSold ? "sold" : lowestNow ? "lowest_now" : "median";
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
    const m = useSold
      ? { priceJpy: soldLowest }
      : lowestNow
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

  const overall = useSold
    ? { priceJpy: soldLowest, daysUsed: 0 }
    : lowestNow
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
    summary: { cheapest, marketJpy: overall.priceJpy, daysUsed: overall.daysUsed, level, bestRank, bestDiscountPct, thresholdPct, marketMode: rules.market_mode, marketSource, soldCount: useSold ? sold.length : 0, soldDays: rules.sold_days },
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
