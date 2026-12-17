/**
 * カードの画像がないとき、そのカードの実際の出品写真を代わりに使う。
 * 「これは別物」にした出品は使わない。最安値の出品 → 販売中で最近見た出品 → それ以外 の順に選ぶ。
 */
type ImageListing = { id: string; image_url: string | null; is_excluded: boolean; status: string; last_seen_at: string };

export function pickListingImage(listings: ImageListing[], preferId?: string | null): string | null {
  const usable = listings.filter((l) => l.image_url && !l.is_excluded);
  const preferred = preferId ? usable.find((l) => l.id === preferId) : undefined;
  if (preferred) return preferred.image_url;
  const sorted = [...usable].sort(
    (a, b) => Number(b.status === "active") - Number(a.status === "active") || b.last_seen_at.localeCompare(a.last_seen_at),
  );
  return sorted[0]?.image_url ?? null;
}
