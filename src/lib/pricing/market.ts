/**
 * 相場とお得判定。
 * 相場 = 直近 N 日の「日次最安値」の中央値。判定する出品自身と「これは別物」は除く。
 * 日次最安値がそろった日が min_days 日未満なら判定しない。
 */

export type DailyPrice = { listingId: string; date: string /* YYYY-MM-DD（日本時間） */; totalJpy: number };

/** 日本時間の日付（YYYY-MM-DD） */
export function toJstDate(d: Date): string {
  return new Date(d.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** YYYY-MM-DD に日数を足す */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** 日ごとの最安値（除外する出品は数えない） */
export function dailyMinimums(rows: DailyPrice[], exclude: ReadonlySet<string> = new Set()): Map<string, number> {
  const mins = new Map<string, number>();
  for (const r of rows) {
    if (exclude.has(r.listingId)) continue;
    const cur = mins.get(r.date);
    if (cur === undefined || r.totalJpy < cur) mins.set(r.date, r.totalJpy);
  }
  return mins;
}

export type MarketPrice = { priceJpy: number | null; daysUsed: number };

/** 相場: today を含む直近 days 日の日次最安値の中央値 */
export function marketPrice(
  rows: DailyPrice[],
  today: string,
  opts: { days: number; minDays: number; exclude?: ReadonlySet<string> },
): MarketPrice {
  const from = addDays(today, -(opts.days - 1));
  const mins = dailyMinimums(rows.filter((r) => r.date >= from && r.date <= today), opts.exclude);
  const values = [...mins.values()];
  if (values.length < opts.minDays) return { priceJpy: null, daysUsed: values.length };
  const m = median(values);
  return { priceJpy: m === null ? null : Math.round(m), daysUsed: values.length };
}

export type DealRank = "great" | "good" | null;
export const DEAL_LABELS: Record<Exclude<DealRank, null>, string> = { great: "かなりお得", good: "お得" };

/** お得判定: 相場より threshold% 以上安ければ「お得」、その multiplier 倍以上なら「かなりお得」 */
export function judgeDeal(
  totalJpy: number,
  marketJpy: number | null,
  thresholdPct: number,
  greatMultiplier: number,
): { rank: DealRank; discountPct: number | null } {
  if (marketJpy === null || marketJpy <= 0) return { rank: null, discountPct: null };
  const discountPct = ((marketJpy - totalJpy) / marketJpy) * 100;
  if (discountPct >= thresholdPct * greatMultiplier) return { rank: "great", discountPct };
  if (discountPct >= thresholdPct) return { rank: "good", discountPct };
  return { rank: null, discountPct };
}

export type MarketLevel = {
  current: number | null; // いまの相場
  low: number | null; // levelDays 日の最安
  high: number | null; // levelDays 日の最高（日次最安値のうち）
  positionPct: number | null; // 0 = 期間の底値、100 = 期間の高値
  label: "安値圏" | "中間" | "高値圏" | null;
  changePct: number | null; // changeDays 日前の相場からの変化（%）
};

/** 相場の位置（90日の幅の中のどこか）と30日の変化 */
export function marketLevel(
  rows: DailyPrice[],
  today: string,
  opts: { marketDays: number; minDays: number; levelDays: number; changeDays: number; exclude?: ReadonlySet<string> },
): MarketLevel {
  const current = marketPrice(rows, today, { days: opts.marketDays, minDays: opts.minDays, exclude: opts.exclude }).priceJpy;
  const from = addDays(today, -(opts.levelDays - 1));
  const mins = [...dailyMinimums(rows.filter((r) => r.date >= from && r.date <= today), opts.exclude).values()];
  const low = mins.length ? Math.min(...mins) : null;
  const high = mins.length ? Math.max(...mins) : null;

  let positionPct: number | null = null;
  let label: MarketLevel["label"] = null;
  if (current !== null && low !== null && high !== null) {
    positionPct = high === low ? 50 : Math.min(100, Math.max(0, ((current - low) / (high - low)) * 100));
    label = positionPct < 100 / 3 ? "安値圏" : positionPct > 200 / 3 ? "高値圏" : "中間";
  }

  const past = marketPrice(rows, addDays(today, -opts.changeDays), {
    days: opts.marketDays,
    minDays: opts.minDays,
    exclude: opts.exclude,
  }).priceJpy;
  const changePct = current !== null && past !== null && past > 0 ? ((current - past) / past) * 100 : null;

  return { current, low, high, positionPct, label, changePct };
}
