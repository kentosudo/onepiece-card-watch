import { describe, expect, it } from "vitest";
import { computeEffectivePrice, estimateImportTax, type PricedListing } from "./effective";
import { addDays, dailyMinimums, judgeDeal, marketLevel, marketPrice, median, toJstDate, type DailyPrice } from "./market";
import { parseCostSettings, type CostSettings } from "./settings";

// テスト用の設定（本番の値は DB にある）
const S: CostSettings = {
  "cost.ebay": { card_fx_fee_pct: 2, default_shipping_usd: null },
  "cost.import_tax": { taxable_ratio: 0.6, exempt_limit_jpy: 10000, duty_pct: 3.2, consumption_tax_pct: 10, handling_fee_jpy: 0 },
  "cost.mercari": { payment_fee_jpy: 0, default_shipping_jpy: 0 },
  "cost.snkrdunk": { buyer_fee_pct: 0, shipping_jpy: 300 },
  "deal.rules": { default_threshold_pct: 15, great_multiplier: 2, market_days: 7, min_days: 3, level_days: 90, change_days: 30, market_mode: "median", sold_days: 30, notify_on_fallback: false },
};
const FX = { USD: 150 };

const ebay = (o: Partial<PricedListing> = {}): PricedListing => ({
  site: "ebay", price: 100, currency: "USD", shipping_cost: 20, shipping_currency: "USD",
  import_charges: null, import_charges_currency: null, ...o,
});

describe("実質支払額", () => {
  it("eBay: 関税の表示があればそれを使い、カード手数料はその合計にかかる", () => {
    const r = computeEffectivePrice(ebay({ import_charges: 10, import_charges_currency: "USD" }), FX, S);
    // (15000 + 3000 + 1500) × 1.02 = 19890
    expect(r.totalJpy).toBe(19890);
    expect(r.importTaxSource).toBe("site");
  });

  it("eBay: 関税の表示がなければ見積もる（課税価格 = 商品代×0.6＋送料）", () => {
    const r = computeEffectivePrice(ebay(), FX, S);
    // 課税価格 = 15000×0.6 + 3000 = 12000 → 関税 384、消費税 (12000+384)×10% = 1238.4
    expect(r.importTax).toBeCloseTo(1622.4);
    // カード手数料は (15000+3000)×2% = 360（見積もった税金は受け取り時に払うので対象外）
    expect(r.totalJpy).toBe(Math.round(15000 + 3000 + 1622.4 + 360));
    expect(r.notes).toContain("関税・消費税は見積もり");
  });

  it("課税価格が1万円以下なら税金は0", () => {
    expect(estimateImportTax(10000, 4000, S["cost.import_tax"])).toBe(0); // 6000+4000 = 10000
    expect(estimateImportTax(10000, 4001, S["cost.import_tax"])).toBeGreaterThan(0);
  });

  it("eBay: 送料が不明なら計算しない", () => {
    const r = computeEffectivePrice(ebay({ shipping_cost: null }), FX, S);
    expect(r.totalJpy).toBeNull();
    expect(r.notes[0]).toContain("送料");
  });

  it("為替レートがない通貨は計算しない", () => {
    const r = computeEffectivePrice(ebay({ currency: "GBP" }), FX, S);
    expect(r.totalJpy).toBeNull();
  });

  it("スニダン: 商品代＋配送料300円（トレカ即購入は購入手数料なし）", () => {
    const r = computeEffectivePrice({ ...ebay(), site: "snkrdunk", price: 50000, currency: "JPY", shipping_cost: null }, FX, S);
    expect(r.totalJpy).toBe(50300);
  });

  it("メルカリ: 送料込みの価格そのまま", () => {
    const r = computeEffectivePrice({ ...ebay(), site: "mercari", price: 48000, currency: "JPY", shipping_cost: null }, FX, S);
    expect(r.totalJpy).toBe(48000);
  });
});

describe("設定の読み込み", () => {
  it("足りない設定があればエラー", () => {
    expect(() => parseCostSettings([{ key: "cost.ebay", value: S["cost.ebay"] }])).toThrow(/cost.import_tax/);
  });
  it("そろっていれば読み込める", () => {
    const rows = Object.entries(S).map(([key, value]) => ({ key, value }));
    expect(parseCostSettings(rows)["deal.rules"].default_threshold_pct).toBe(15);
  });
});

describe("日付", () => {
  it("日本時間の日付にする", () => {
    expect(toJstDate(new Date("2026-12-17T15:30:00Z"))).toBe("2026-12-18");
    expect(toJstDate(new Date("2026-12-17T14:59:00Z"))).toBe("2026-12-17");
  });
  it("日数を足す（月またぎ）", () => {
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });
});

// 出品 A が毎日 10万円、B が 9万円、判定したい C が 7万円
const TODAY = "2026-12-18";
const rows: DailyPrice[] = [];
for (let i = 0; i < 7; i++) {
  const date = addDays(TODAY, -i);
  rows.push({ listingId: "A", date, totalJpy: 100000 });
  if (i < 5) rows.push({ listingId: "B", date, totalJpy: 90000 + i * 1000 });
  rows.push({ listingId: "C", date, totalJpy: 70000 });
}

describe("相場", () => {
  it("中央値", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    expect(median([])).toBeNull();
  });

  it("日次最安値は除外した出品を数えない", () => {
    const mins = dailyMinimums(rows, new Set(["C"]));
    expect(mins.get(TODAY)).toBe(90000);
    expect(mins.get(addDays(TODAY, -6))).toBe(100000);
  });

  it("相場は判定する出品自身を除いた直近7日の日次最安値の中央値", () => {
    // 日次最安値（C 以外）: 90000, 91000, 92000, 93000, 94000, 100000, 100000 → 中央値 93000
    const m = marketPrice(rows, TODAY, { days: 7, minDays: 3, exclude: new Set(["C"]) });
    expect(m).toEqual({ priceJpy: 93000, daysUsed: 7 });
  });

  it("3日分未満なら判定しない", () => {
    const few = rows.filter((r) => r.date >= addDays(TODAY, -1));
    expect(marketPrice(few, TODAY, { days: 7, minDays: 3 }).priceJpy).toBeNull();
  });

  it("8日以上前のデータは使わない", () => {
    const old: DailyPrice[] = [...rows, { listingId: "D", date: addDays(TODAY, -7), totalJpy: 1 }];
    expect(marketPrice(old, TODAY, { days: 7, minDays: 3, exclude: new Set(["C"]) }).priceJpy).toBe(93000);
  });
});

describe("お得判定", () => {
  it("15%以上安ければお得、30%以上でかなりお得", () => {
    expect(judgeDeal(85000, 100000, 15, 2).rank).toBe("good");
    expect(judgeDeal(85001, 100000, 15, 2).rank).toBeNull();
    expect(judgeDeal(70000, 100000, 15, 2).rank).toBe("great");
    expect(judgeDeal(70000, 93000, 15, 2).discountPct).toBeCloseTo(24.73, 1);
  });
  it("相場がなければ判定しない", () => {
    expect(judgeDeal(1, null, 15, 2)).toEqual({ rank: null, discountPct: null });
  });
});

describe("相場の位置と変化", () => {
  const opts = { marketDays: 7, minDays: 3, levelDays: 90, changeDays: 30 };
  it("90日の幅の中の位置", () => {
    const hist: DailyPrice[] = [
      { listingId: "X", date: addDays(TODAY, -60), totalJpy: 50000 },
      { listingId: "X", date: addDays(TODAY, -50), totalJpy: 150000 },
      ...[0, 1, 2].map((i) => ({ listingId: "X", date: addDays(TODAY, -i), totalJpy: 75000 })),
    ];
    const lv = marketLevel(hist, TODAY, opts);
    expect(lv.current).toBe(75000);
    expect(lv.positionPct).toBe(25);
    expect(lv.label).toBe("安値圏");
    expect(lv.changePct).toBeNull(); // 30日前の相場はデータ不足
  });
  it("30日前との変化", () => {
    const hist: DailyPrice[] = [
      ...[0, 1, 2].map((i) => ({ listingId: "X", date: addDays(TODAY, -30 - i), totalJpy: 100000 })),
      ...[0, 1, 2].map((i) => ({ listingId: "X", date: addDays(TODAY, -i), totalJpy: 110000 })),
    ];
    const lv = marketLevel(hist, TODAY, opts);
    expect(lv.changePct).toBeCloseTo(10);
    expect(lv.label).toBe("高値圏");
  });
});
