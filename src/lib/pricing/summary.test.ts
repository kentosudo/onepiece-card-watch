import { describe, expect, it } from "vitest";
import { addDays, type DailyPrice } from "./market";
import type { CostSettings } from "./settings";
import { dailySeries, evaluateCard, type SummaryListing } from "./summary";

const S: CostSettings = {
  "cost.ebay": { card_fx_fee_pct: 0, default_shipping_usd: null },
  "cost.import_tax": { taxable_ratio: 0.6, exempt_limit_jpy: 10000, duty_pct: 0, consumption_tax_pct: 10, handling_fee_jpy: 0 },
  "cost.mercari": { payment_fee_jpy: 0, default_shipping_jpy: 0 },
  "cost.snkrdunk": { buyer_fee_pct: 0, shipping_jpy: 0 },
  "deal.rules": { default_threshold_pct: 15, great_multiplier: 2, market_days: 7, min_days: 3, level_days: 90, change_days: 30, market_mode: "median", sold_days: 30, notify_on_fallback: false },
};
const TODAY = "2026-12-18";
const jpy = (id: string, price: number, extra: Partial<SummaryListing> = {}): SummaryListing => ({
  id, site: "snkrdunk", price, currency: "JPY", shipping_cost: null, shipping_currency: null,
  import_charges: null, import_charges_currency: null, status: "active", is_excluded: false, ...extra,
});
const daily: DailyPrice[] = [];
for (let i = 0; i < 5; i++) {
  daily.push({ listingId: "A", date: addDays(TODAY, -i), totalJpy: 100000 });
  daily.push({ listingId: "B", date: addDays(TODAY, -i), totalJpy: 80000 });
  daily.push({ listingId: "X", date: addDays(TODAY, -i), totalJpy: 10000 }); // 別物
}

describe("カードの評価", () => {
  const run = (excluded: string[]) =>
    evaluateCard({
      listings: [jpy("A", 100000), jpy("B", 80000), jpy("X", 10000, { is_excluded: true })],
      daily, excludedIds: new Set(excluded), settings: S, fx: {}, thresholdPct: null, today: TODAY,
    });

  it("別物は最安値・相場に入れない。B は自分を除いた相場（A=10万）より20%安いのでお得", () => {
    const { evaluations, summary } = run(["X"]);
    expect(summary.cheapest).toEqual({ listingId: "B", totalJpy: 80000, site: "snkrdunk" });
    expect(summary.marketJpy).toBe(80000);
    expect(evaluations.get("B")!.marketJpy).toBe(100000);
    expect(evaluations.get("B")!.rank).toBe("good");
    expect(summary.bestRank).toBe("good");
    expect(evaluations.get("X")!.rank).toBeNull();
  });

  it("カードごとの閾値を使う", () => {
    const r = evaluateCard({
      listings: [jpy("A", 100000), jpy("B", 80000)], daily, excludedIds: new Set(["X"]),
      settings: S, fx: {}, thresholdPct: 25, today: TODAY,
    });
    expect(r.summary.bestRank).toBeNull();
    expect(r.summary.thresholdPct).toBe(25);
  });

  it("グラフ用の系列はデータのない日を null にする", () => {
    const s = dailySeries(daily, new Set(["X"]), TODAY, 7);
    expect(s).toHaveLength(7);
    expect(s[6]).toEqual({ date: TODAY, minJpy: 80000 });
    expect(s[0].minJpy).toBeNull();
  });
});

describe("相場 = 3サイトの今の最安値（lowest_now）", () => {
  const L: CostSettings = { ...S, "deal.rules": { ...S["deal.rules"], market_mode: "lowest_now" } };
  const run = (listings: SummaryListing[]) =>
    evaluateCard({ listings, daily: [], excludedIds: new Set(), settings: L, fx: {}, thresholdPct: null, today: TODAY });

  it("各出品は「自分以外の今の最安値」と比べる。記録の日数が足りなくても判定できる", () => {
    const { evaluations, summary } = run([
      jpy("eb", 120000, { site: "ebay" }),
      jpy("me", 100000, { site: "mercari" }),
      jpy("sn", 80000),
    ]);
    expect(evaluations.get("sn")!.marketJpy).toBe(100000);
    expect(evaluations.get("sn")!.rank).toBe("good");
    expect(evaluations.get("me")!.marketJpy).toBe(80000);
    expect(evaluations.get("me")!.rank).toBeNull();
    expect(summary.marketJpy).toBe(80000);
  });

  it("売り切れ・別物は相場に使わない。比べる相手がいなければ判定しない", () => {
    const { evaluations } = run([
      jpy("sold", 50000, { status: "removed" }),
      jpy("fake", 10000, { is_excluded: true }),
      jpy("only", 90000),
    ]);
    expect(evaluations.get("only")!.marketJpy).toBeNull();
    expect(evaluations.get("only")!.rank).toBeNull();
  });
});


describe("相場 = 直近30日に売れた価格の最安値（sold_lowest）", () => {
  const L: CostSettings = { ...S, "deal.rules": { ...S["deal.rules"], market_mode: "sold_lowest", sold_days: 30, notify_on_fallback: false } };
  const run = (listings: SummaryListing[]) =>
    evaluateCard({ listings, daily: [], excludedIds: new Set(), settings: L, fx: {}, thresholdPct: null, today: TODAY });
  const sold = (id: string, price: number, at: string | null, extra: Partial<SummaryListing> = {}) =>
    jpy(id, price, { site: "mercari", status: "sold", status_changed_at: at, ...extra });

  it("30日以内に売れた価格のうち一番安い金額を相場にする（古い・日付不明・別物は使わない）", () => {
    const { evaluations, summary } = run([
      sold("s1", 120000, "2026-12-10T03:00:00Z"),
      sold("s2", 100000, "2026-12-01T03:00:00Z"),
      sold("old", 50000, "2026-10-01T03:00:00Z"),
      sold("nodate", 40000, null),
      sold("fake", 30000, "2026-12-15T03:00:00Z", { is_excluded: true }),
      jpy("a", 80000),
    ]);
    expect(summary.marketJpy).toBe(100000);
    expect(summary.marketSource).toBe("sold");
    expect(summary.soldCount).toBe(2);
    expect(evaluations.get("a")!.marketJpy).toBe(100000);
    expect(evaluations.get("a")!.rank).toBe("good");
  });

  it("売れた記録がなければ「今の最安値」で代用する", () => {
    const { evaluations, summary } = run([jpy("a", 80000), jpy("b", 100000)]);
    expect(summary.marketSource).toBe("lowest_now");
    expect(evaluations.get("a")!.marketJpy).toBe(100000);
  });
});
