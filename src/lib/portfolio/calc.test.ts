import { describe, expect, it } from "vitest";
import { csvCell, netProceeds, parseSellSettings, sellFees, summarize, toCsv, valueHolding, type Holding, type SellSettings } from "./calc";

const s: SellSettings = {
  "sell.snkrdunk": { fee_pct: 9.5, payout_fee_jpy_under_30000: 200, payout_fee_jpy_30000_or_more: 300 },
  "sell.mercari": { fee_pct: 10, payout_fee_jpy: 200 },
  "sell.default_site": "snkrdunk",
};

const base: Holding = { id: "h1", card_id: "c1", quantity: 1, purchase_price_jpy: 80000, status: "holding", sold_price_jpy: null, sold_fees_jpy: null, sold_site: null };

describe("売却の手数料・手取り", () => {
  it("スニダン: 9.5%＋振込手数料（3万円以上で300円）", () => {
    expect(sellFees(100000, "snkrdunk", s)).toBe(9500 + 300);
    expect(sellFees(20000, "snkrdunk", s)).toBe(1900 + 200);
    expect(netProceeds(100000, "snkrdunk", s)).toBe(90200);
  });
  it("メルカリ: 10%＋振込手数料", () => expect(netProceeds(100000, "mercari", s)).toBe(89800));
  it("分からない売却先は計算しない", () => expect(sellFees(100000, "other", s)).toBeNull());
  it("設定が足りなければ分かるエラー", () => {
    expect(() => parseSellSettings([{ key: "sell.mercari", value: { fee_pct: 10, payout_fee_jpy: 200 } }])).toThrow(/sell\.snkrdunk/);
  });
});

describe("1行の評価", () => {
  it("所有中: 相場からスニダンの手数料を引いた手取り − 取得額 = 含み損益", () => {
    const v = valueHolding(base, 100000, s);
    expect(v).toMatchObject({ costJpy: 80000, valueJpy: 100000, netJpy: 90200, pnlJpy: 10200, realized: false });
    expect(v.pnlPct).toBeCloseTo(12.75);
  });
  it("所有中・2枚", () => {
    expect(valueHolding({ ...base, quantity: 2 }, 100000, s)).toMatchObject({ costJpy: 160000, valueJpy: 200000, netJpy: 180400, pnlJpy: 20400 });
  });
  it("相場がまだないときは評価しない", () => {
    expect(valueHolding(base, null, s)).toMatchObject({ valueJpy: null, pnlJpy: null });
  });
  it("売却済み: 実際の手数料があればそれを使う", () => {
    const v = valueHolding({ ...base, status: "sold", sold_price_jpy: 120000, sold_fees_jpy: 5000, sold_site: "other" }, null, s);
    expect(v).toMatchObject({ netJpy: 115000, pnlJpy: 35000, realized: true });
  });
  it("売却済み: 手数料が空なら売却先の設定で見積もる", () => {
    const v = valueHolding({ ...base, status: "sold", sold_price_jpy: 120000, sold_site: "mercari" }, null, s);
    expect(v.pnlJpy).toBe(120000 - 12200 - 80000);
  });
});

describe("合計", () => {
  it("含み損益は評価できた分だけ、確定損益は売却済みだけを足す", () => {
    const rows = [
      { holding: base, valuation: valueHolding(base, 100000, s) },
      { holding: { ...base, id: "h2" }, valuation: valueHolding({ ...base, id: "h2" }, null, s) },
      { holding: { ...base, id: "h3", status: "sold" as const, sold_price_jpy: 90000, sold_fees_jpy: 0 }, valuation: valueHolding({ ...base, id: "h3", status: "sold", sold_price_jpy: 90000, sold_fees_jpy: 0 }, null, s) },
    ];
    expect(summarize(rows)).toMatchObject({ holdingCount: 2, valuedCount: 1, costJpy: 160000, valuedCostJpy: 80000, valueJpy: 100000, unrealizedPnlJpy: 10200, realizedPnlJpy: 10000, soldCount: 1 });
  });
});

describe("CSV", () => {
  it("カンマ・引用符・数式に気をつける", () => {
    expect(csvCell('a,"b"')).toBe('"a,""b"""');
    expect(csvCell("=HYPERLINK()")).toBe("'=HYPERLINK()");
    expect(csvCell(-1200)).toBe("-1200");
    expect(toCsv(["a"], [[1]]).startsWith("﻿a\r\n1")).toBe(true);
  });
});
