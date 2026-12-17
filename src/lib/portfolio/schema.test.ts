import { describe, expect, it } from "vitest";
import { holdingInputSchema } from "./schema";

const base = {
  card_id: "03f30641-d89e-4dc4-9e9b-81620b13cdd2",
  quantity: "1",
  purchase_price_jpy: "¥1,200,000",
  purchase_date: "2026-12-01",
  purchase_site: "mercari",
  cert_number: "",
  memo: "",
  status: "holding",
  sold_price_jpy: "99999",
  sold_fees_jpy: "",
  sold_date: "",
  sold_site: null,
};

describe("所有カードの入力", () => {
  it("金額の「¥」「,」を取り除き、所有中なら売却の欄は空にする", () => {
    const r = holdingInputSchema.parse(base);
    expect(r.purchase_price_jpy).toBe(1200000);
    expect(r.sold_price_jpy).toBeNull();
    expect(r.cert_number).toBeNull();
  });
  it("全角数字も読める", () => {
    expect(holdingInputSchema.parse({ ...base, purchase_price_jpy: "８００００円" }).purchase_price_jpy).toBe(80000);
  });
  it("売却済みなのに売値がなければエラー", () => {
    const r = holdingInputSchema.safeParse({ ...base, status: "sold", sold_price_jpy: "" });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0].path[0]).toBe("sold_price_jpy");
  });
  it("数字でない金額・カード未選択はエラー", () => {
    expect(holdingInputSchema.safeParse({ ...base, purchase_price_jpy: "abc" }).success).toBe(false);
    expect(holdingInputSchema.safeParse({ ...base, card_id: "" }).success).toBe(false);
  });
});
