import { DEAL_LABELS, type DealRank } from "@/lib/pricing/market";

/** お得判定のバッジ（色だけでなく必ず文字でも示す） */
export function DealBadge({ rank, discountPct }: { rank: DealRank; discountPct?: number | null }) {
  if (!rank) return null;
  const cls =
    rank === "great"
      ? "bg-red-600 text-white dark:bg-red-500"
      : "bg-orange-100 text-orange-900 dark:bg-orange-900/50 dark:text-orange-100";
  return (
    <span className={"inline-flex items-center rounded-full px-2 text-[11px] font-bold " + cls}>
      {rank === "great" ? "🔥 " : ""}
      {DEAL_LABELS[rank]}
      {discountPct != null && ` −${Math.floor(discountPct)}%`}
    </span>
  );
}

export function formatYen(v: number | null | undefined): string {
  if (v === null || v === undefined) return "—";
  return `¥${Math.round(v).toLocaleString("ja-JP")}`;
}
