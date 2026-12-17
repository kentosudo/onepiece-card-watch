import { describe, expect, it } from "vitest";
import { soldAt, uniqueByExternalId, buildSearchUrl, detectBlock, inRotation, isGoneFromSearch, isPriceChanged, normalizeMercariItem, parseMercariPrice, parseYen } from "./parse";

const settings = { enabled: true, query_template: "{card_number} PSA10", sort: "price", order: "asc", wait_seconds: 6, rotation_hours: 3, max_items: 120 };

describe("メルカリの読み取り", () => {
  it("検索URL（販売中・安い順）", () => {
    const u = new URL(buildSearchUrl("OP05-119", settings));
    expect(u.hostname).toBe("jp.mercari.com");
    expect(u.searchParams.get("keyword")).toBe("OP05-119 PSA10");
    expect(u.searchParams.get("status")).toBe("on_sale");
    expect(u.searchParams.get("sort")).toBe("price");
    expect(u.searchParams.get("price_min")).toBeNull();
    expect(new URL(buildSearchUrl("OP05-119", { ...settings, price_min_jpy: 20000 })).searchParams.get("price_min")).toBe("20000");
  });

  it("金額を読む", () => {
    expect(parseYen("¥ 34,000 PSA10 ルフィ")).toBe(34000);
    expect(parseYen("￥98,000")).toBe(98000);
    expect(parseYen("価格なし")).toBeNull();
  });

  it("海外から見た US$ 表示は為替で円に戻す（為替がなければ読まない）", () => {
    expect(parseMercariPrice("US$ 35,902.03 ルフィ", 160)).toEqual({ jpy: 5744325, converted: true });
    expect(parseMercariPrice("¥ 34,000", 160)).toEqual({ jpy: 34000, converted: false });
    expect(parseMercariPrice("US$ 100.00", null)).toBeNull();
    // メルカリ独自レートの割高分（4.8%）を差し引く: US$7,764 × 162 ÷ 1.048 ≒ 120万円
    expect(parseMercariPrice("US$ 7,764.00", 162, 4.8)?.jpy).toBe(1200160);
    expect(normalizeMercariItem({ href: "/item/m1", text: "US$ 100.00 PSA10 OP05-119", alt: null, img: null }, 150)?.price).toBe(15000);
  });

  it("換算した価格は2%以内の差を値下げ・値上げとみなさない", () => {
    expect(isPriceChanged(100000, 101000, true)).toBe(false);
    expect(isPriceChanged(100000, 95000, true)).toBe(true);
    expect(isPriceChanged(100000, 100001, false)).toBe(true);
  });

  it("個人出品を保存の形にする（ショップ出品は対象外）", () => {
    const n = normalizeMercariItem({
      href: "/item/m98681043246",
      text: "¥ 34,000 PSA10 モンキー・D・ルフィ パラレル OP05-119",
      alt: "PSA10 モンキー・D・ルフィ パラレル OP05-119のサムネイル",
      img: "https://static.mercdn.net/thumb/item/webp/m98681043246_1.jpg",
    });
    expect(n).toMatchObject({ external_id: "m98681043246", price: 34000, currency: "JPY", title: "PSA10 モンキー・D・ルフィ パラレル OP05-119", shipping_cost: null });
    expect(normalizeMercariItem({ href: "/shops/product/abc", text: "¥ 1,000", alt: "x", img: null })).toBeNull();
    expect(normalizeMercariItem({ href: "/item/m1", text: "現在 ¥ 1,550,000 PSA10 ルフィ", alt: "x", img: null })).toBeNull(); // オークション
  });

  it("ブロックを見分ける（ふつうの検索結果は通す）", () => {
    expect(detectBlock({ httpStatus: 429, title: "", bodyText: "", itemCount: 0 })).toBe("HTTP 429");
    expect(detectBlock({ httpStatus: 200, title: "Access Denied", bodyText: "", itemCount: 0 })).toContain("access denied");
    expect(detectBlock({ httpStatus: 200, title: "メルカリ", bodyText: "", itemCount: 0 })).toBe("検索結果のページが表示されませんでした");
    expect(detectBlock({ httpStatus: 200, title: "メルカリ", bodyText: "OP05-119 の検索結果", itemCount: 0 })).toBeNull();
    expect(detectBlock({ httpStatus: 200, title: "メルカリ", bodyText: "OP05-119 の検索結果", itemCount: 30 })).toBeNull();
  });

  it("検索に出なくなった出品の扱い", () => {
    const seen = { min: 50000, max: 900000 };
    expect(isGoneFromSearch(300000, seen, "desc", false)).toBe(true); // 高い順: 範囲内なのに出ない → なくなった
    expect(isGoneFromSearch(30000, seen, "desc", false)).toBe(false); // 読んだ範囲より安い → まだ分からない
    expect(isGoneFromSearch(30000, seen, "asc", false)).toBe(true); // 安い順なら範囲内
    expect(isGoneFromSearch(30000, seen, "desc", true)).toBe(true); // 最後まで読んだ
    expect(isGoneFromSearch(30000, null, "desc", false)).toBe(false);
  });

  it("3時間で全カードを1周する", () => {
    const now = new Date("2026-12-18T03:00:00Z");
    const picked = [0, 1, 2, 3, 4, 5].filter((i) => inRotation(i, now, 3));
    expect(picked).toHaveLength(2);
    const all = new Set([0, 1, 2].flatMap((h) => [0, 1, 2, 3, 4, 5].filter((i) => inRotation(i, new Date(now.getTime() + h * 3600e3), 3))));
    expect(all.size).toBe(6);
  });

  it("同じ出品が2回出てきても1件にする", () => {
    expect(uniqueByExternalId([{ external_id: "m1" }, { external_id: "m2" }, { external_id: "m1" }]).map((l) => l.external_id)).toEqual(["m1", "m2"]);
  });
});

describe("売れた日時", () => {
  const NOW = "2026-12-18T00:00:00Z";
  it("販売中だった出品は今、なくなった判定済みならその時刻", () => {
    expect(soldAt({ status: "active", status_changed_at: null }, false, NOW)).toBe(NOW);
    expect(soldAt({ status: "removed", status_changed_at: "2026-12-17T00:00:00Z" }, true, NOW)).toBe("2026-12-17T00:00:00Z");
  });
  it("初回の検索で初めて見た売り切れは日付不明、2回目以降は今", () => {
    expect(soldAt(undefined, true, NOW)).toBeNull();
    expect(soldAt(undefined, false, NOW)).toBe(NOW);
  });
  it("売り切れの検索 URL は sold_out・新しい順", () => {
    const u = new URL(buildSearchUrl("OP05-119", { enabled: true, query_template: "{card_number} PSA10", sort: "price", order: "desc", wait_seconds: 5, rotation_hours: 3, max_items: 60 }, "sold"));
    expect(u.searchParams.get("status")).toBe("sold_out");
    expect(u.searchParams.get("sort")).toBe("created_time");
  });
});

describe("売り切れのショップ商品", () => {
  const item = { href: "/shops/product/2JaKgKYZk5277rHUrn5sBS", text: "SOLD ¥ 566,500 【PSA10】ルフィ (コミパラ) {EB02-061}", alt: "【PSA10】ルフィ (コミパラ) {EB02-061}のサムネイル 売り切れ", img: null };
  it("売り切れ用ではショップ商品も読み、タイトルの「売り切れ」を外す", () => {
    const n = normalizeMercariItem(item, null, 0, true)!;
    expect(n.external_id).toBe("shop-2JaKgKYZk5277rHUrn5sBS");
    expect(n.price).toBe(566500);
    expect(n.title).toBe("【PSA10】ルフィ (コミパラ) {EB02-061}");
  });
  it("販売中の取得ではショップ商品は読まない", () => {
    expect(normalizeMercariItem(item)).toBeNull();
  });
});

