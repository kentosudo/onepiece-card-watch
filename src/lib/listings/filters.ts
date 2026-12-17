/** 相場に使う「売れた価格」を読む期間（設定 sold_days より長めに取り、日数の絞り込みは計算側で行う） */
export const SOLD_LOOKBACK_DAYS = 120;

/** PostgREST の or 条件: 販売中 + 最近売れたもの */
export function activeOrRecentSoldFilter(now = new Date()): string {
  const from = new Date(now.getTime() - SOLD_LOOKBACK_DAYS * 86400e3).toISOString().slice(0, 10);
  return `status.eq.active,and(status.eq.sold,status_changed_at.gte.${from})`;
}
