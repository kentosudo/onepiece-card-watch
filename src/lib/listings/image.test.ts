import { describe, expect, it } from "vitest";
import { pickListingImage } from "./image";

const l = (id: string, image_url: string | null, extra: Partial<{ is_excluded: boolean; status: string; last_seen_at: string }> = {}) => ({
  id, image_url, is_excluded: false, status: "active", last_seen_at: "2026-12-18T00:00:00Z", ...extra,
});

describe("出品写真をカード画像の代わりに使う", () => {
  it("最安値の出品の写真を優先する", () => {
    expect(pickListingImage([l("a", "A"), l("b", "B")], "b")).toBe("B");
  });
  it("別物にした出品・写真のない出品は使わない", () => {
    expect(pickListingImage([l("a", "A", { is_excluded: true }), l("b", null), l("c", "C")], "a")).toBe("C");
  });
  it("販売中で最近見た出品を選ぶ", () => {
    expect(pickListingImage([l("a", "A", { status: "removed", last_seen_at: "2026-12-19T00:00:00Z" }), l("b", "B", { last_seen_at: "2026-12-10T00:00:00Z" })])).toBe("B");
  });
  it("写真が1枚もなければ null", () => {
    expect(pickListingImage([])).toBeNull();
  });
});
