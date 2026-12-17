import type { CardSummary } from "@/lib/pricing/summary";
import { SITE_LABELS } from "@/components/listings/site-label";
import { DealBadge, formatYen } from "./deal-badge";

function formatChange(pct: number): string {
  const v = Math.round(pct * 10) / 10;
  if (v === 0) return "±0%";
  return `${v > 0 ? "+" : "−"}${Math.abs(v).toFixed(1)}%`;
}

/** カード詳細の上部: 現在の最安値・相場・相場の位置 */
export function PriceSummary({ summary, minDays }: { summary: CardSummary; minDays: number }) {
  const lv = summary.level;
  return (
    <div className="space-y-3 rounded-2xl border p-4">
      <div className="grid grid-cols-2 gap-3">
        <div>
          <p className="text-xs text-muted-foreground">いまの最安値（実質）</p>
          <p className="text-2xl font-bold">{formatYen(summary.cheapest?.totalJpy)}</p>
          {summary.cheapest && (
            <p className="text-[11px] text-muted-foreground">{SITE_LABELS[summary.cheapest.site]}・送料と手数料込み</p>
          )}
          <div className="mt-1">
            <DealBadge rank={summary.bestRank} discountPct={summary.bestDiscountPct} />
          </div>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">
            {summary.marketSource === "sold"
              ? "相場（直近に売れた最安値）"
              : summary.marketSource === "lowest_now"
              ? "相場（3サイトの今の最安値）"
              : "相場（直近7日の中央値）"}
          </p>
          <p className="text-2xl font-bold">{formatYen(summary.marketJpy)}</p>
          {summary.marketSource === "sold" && (
            <p className="text-[11px] text-muted-foreground">直近{summary.soldDays}日に売れた{summary.soldCount}件（スニダン・メルカリ）のうち一番安い金額</p>
          )}
          {summary.marketSource === "lowest_now" && summary.marketJpy !== null && (
            <p className="text-[11px] text-muted-foreground">
              {summary.marketMode === "sold_lowest" ? "売れた記録がまだないため、今の最安値で代用中" : "新しい出品は、それ以外の最安値と比べて判定します"}
            </p>
          )}
          {summary.marketSource === "lowest_now" && summary.marketJpy === null && (
            <p className="text-[11px] text-muted-foreground">販売中の出品がまだありません</p>
          )}
          {summary.marketSource === "median" && summary.marketJpy === null && (
            <p className="text-[11px] text-muted-foreground">
              記録が{minDays}日分たまると出ます（いま{summary.daysUsed}日分）
            </p>
          )}
        </div>
      </div>

      {lv && lv.positionPct !== null && (
        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="text-muted-foreground">90日の中での位置</span>
            <span className="font-bold">
              {lv.label}
              {lv.changePct !== null && (
                <span className="ml-2 font-normal text-muted-foreground">
                  30日前より {formatChange(lv.changePct)}
                </span>
              )}
            </span>
          </div>
          <div className="relative h-2 rounded-full bg-gradient-to-r from-green-200 via-muted to-red-200 dark:from-green-900 dark:to-red-900">
            <span
              className="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-background bg-foreground"
              style={{ left: `${lv.positionPct}%` }}
              aria-hidden
            />
          </div>
          <div className="flex justify-between text-[10px] text-muted-foreground">
            <span>安い {formatYen(lv.low)}</span>
            <span>高い {formatYen(lv.high)}</span>
          </div>
        </div>
      )}

      <p className="text-[11px] text-muted-foreground">
        お得の目安：相場より{summary.thresholdPct}%以上安いと「お得」。実質＝商品代＋送料＋手数料＋関税など（設定値はすべて要確認）
      </p>
    </div>
  );
}
