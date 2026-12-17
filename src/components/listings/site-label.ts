export const SITE_LABELS: Record<string, string> = {
  ebay: "eBay",
  mercari: "メルカリ",
  snkrdunk: "スニダン",
};

/** 金額を通貨つきで表示（JPY は小数なし） */
export function formatMoney(value: number | null, currency: string | null): string {
  if (value === null || currency === null) return "不明";
  return new Intl.NumberFormat("ja-JP", {
    style: "currency",
    currency,
    maximumFractionDigits: currency === "JPY" ? 0 : 2,
  }).format(value);
}
