import { describe, expect, it } from "vitest";
import { buildSearchUrl, detectBlock, inRotation, isGoneFromSearch, normalizeMercariItem, parseYen } from "./parse";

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
});
