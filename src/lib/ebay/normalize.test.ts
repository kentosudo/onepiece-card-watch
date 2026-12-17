import { describe, expect, it } from "vitest";
import { cheapestShipping, normalizeEbayItem } from "./normalize";

describe("cheapestShipping", () => {
  it("送料の分かる選択肢のうち最安を選ぶ", () => {
    const r = cheapestShipping([
      { shippingCost: { value: "30.00", currency: "USD" } },
      { shippingCostType: "CALCULATED" },
      { shippingCost: { value: "18.50", currency: "USD" }, importCharges: { value: "5.00", currency: "USD" } },
    ]);
    expect(r?.shippingCost?.value).toBe("18.50");
  });
  it("送料が分からなければ null", () => {
    expect(cheapestShipping(undefined)).toBeNull();
    expect(cheapestShipping([{ shippingCostType: "CALCULATED" }])).toBeNull();
  });
});

describe("normalizeEbayItem", () => {
  it("保存する形にそろえる", () => {
    const r = normalizeEbayItem({
      itemId: "v1|123|0",
      title: "PSA 10 OP05-119 Luffy Manga",
      price: { value: "1200.00", currency: "USD" },
      itemWebUrl: "https://www.ebay.com/itm/123",
      image: { imageUrl: "https://i.ebayimg.com/x.jpg" },
      shippingOptions: [{ shippingCost: { value: "25.00", currency: "USD" }, shippingCostType: "FIXED" }],
      itemLocation: { country: "US" },
      seller: { username: "seller1" },
    });
    expect(r).toEqual({
      external_id: "v1|123|0",
      url: "https://www.ebay.com/itm/123",
      title: "PSA 10 OP05-119 Luffy Manga",
      image_url: "https://i.ebayimg.com/x.jpg",
      price: 1200,
      currency: "USD",
      shipping_cost: 25,
      shipping_currency: "USD",
      shipping_type: "FIXED",
      import_charges: null,
      import_charges_currency: null,
      seller: "seller1",
      item_country: "US",
    });
  });
  it("価格が無い出品は使わない", () => {
    expect(normalizeEbayItem({ itemId: "x", title: "t", itemWebUrl: "u" })).toBeNull();
  });
});
