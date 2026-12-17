import type { EbayItemSummary, EbayShippingOption } from "./client";

export type NormalizedListing = {
  external_id: string;
  url: string;
  title: string;
  image_url: string | null;
  price: number;
  currency: string;
  shipping_cost: number | null;
  shipping_currency: string | null;
  shipping_type: string | null;
  import_charges: number | null;
  import_charges_currency: string | null;
  seller: string | null;
  item_country: string | null;
};

/** 送料の選択肢のうち、いちばん安いもの（送料が分かるものだけ） */
export function cheapestShipping(options: EbayShippingOption[] | undefined): EbayShippingOption | null {
  const known = (options ?? []).filter((o) => o.shippingCost?.value !== undefined);
  if (known.length === 0) return null;
  return known.reduce((a, b) => (Number(b.shippingCost!.value) < Number(a.shippingCost!.value) ? b : a));
}

/** eBay の出品データを、DB に保存する形にそろえる。価格が無いものは null */
export function normalizeEbayItem(item: EbayItemSummary): NormalizedListing | null {
  if (!item.price) return null;
  const ship = cheapestShipping(item.shippingOptions);
  return {
    external_id: item.itemId,
    url: item.itemWebUrl,
    title: item.title,
    image_url: item.image?.imageUrl ?? null,
    price: Number(item.price.value),
    currency: item.price.currency,
    shipping_cost: ship ? Number(ship.shippingCost!.value) : null,
    shipping_currency: ship?.shippingCost?.currency ?? null,
    shipping_type: ship?.shippingCostType ?? null,
    import_charges: ship?.importCharges ? Number(ship.importCharges.value) : null,
    import_charges_currency: ship?.importCharges?.currency ?? null,
    seller: item.seller?.username ?? null,
    item_country: item.itemLocation?.country ?? null,
  };
}
