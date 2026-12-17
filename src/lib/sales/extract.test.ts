import { describe, expect, it } from "vitest";
import { cleanSales, saleExternalIds } from "./extract";

const TODAY = "2026-12-18";

describe("販売履歴の読み取り結果を絞る", () => {
  it("PSA10 で日付と金額が正しい取引だけ残す", () => {
    const r = cleanSales(
      {
        sales: [
          { date: "2026-12-17", price_jpy: 142000, condition: "PSA10" },
          { date: "2026-12-16", price_jpy: 60000, condition: "PSA9" },
          { date: null, price_jpy: 150000, condition: "PSA10" },
          { date: "2026-12-30", price_jpy: 150000, condition: "PSA10" },
          { date: "2024-01-01", price_jpy: 150000, condition: "PSA10" },
          { date: "2026-12-10", price_jpy: 0, condition: "PSA10" },
          { date: "2026-12-10", price_jpy: 139000, condition: "psa 10" },
          { date: "2026-12-10", price_jpy: 139000, condition: "PSA100" },
        ],
      },
      "PSA10",
      TODAY,
    );
    expect(r).toEqual([
      { date: "2026-12-17", priceJpy: 142000 },
      { date: "2026-12-10", priceJpy: 139000 },
    ]);
  });

  it("同じ日・同じ金額が2件あれば別々に数え、同じ内容を2回送っても同じ識別子になる", () => {
    const sales = [
      { date: "2026-12-17", priceJpy: 142000 },
      { date: "2026-12-17", priceJpy: 142000 },
      { date: "2026-12-10", priceJpy: 139000 },
    ];
    expect(saleExternalIds(sales)).toEqual(["sale-2026-12-17-142000-1", "sale-2026-12-17-142000-2", "sale-2026-12-10-139000-1"]);
    expect(saleExternalIds(sales)).toEqual(saleExternalIds([...sales]));
  });
});
