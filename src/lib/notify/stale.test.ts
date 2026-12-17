import { describe, expect, it } from "vitest";
import { isStaleMailListing, shouldNotifyCard } from "./run";

describe("古いお知らせメールの出品は通知しない", () => {
  const now = new Date("2026-12-18T00:00:00Z");
  it("スニダンでメールが60分より古ければ通知しない", () => {
    expect(isStaleMailListing({ site: "snkrdunk", last_seen_at: "2026-12-17T12:58:00Z" }, 60, now)).toBe(true);
    expect(isStaleMailListing({ site: "snkrdunk", last_seen_at: "2026-12-17T23:30:00Z" }, 60, now)).toBe(false);
  });
  it("スニダン以外は対象外", () => {
    expect(isStaleMailListing({ site: "mercari", last_seen_at: "2026-12-01T00:00:00Z" }, 60, now)).toBe(false);
  });
});

describe("相場が代用中のカードの通知", () => {
  it("売れた価格で相場が出ているカードは通知、代用中は設定で許したときだけ", () => {
    expect(shouldNotifyCard({ marketMode: "sold_lowest", marketSource: "sold" }, false)).toBe(true);
    expect(shouldNotifyCard({ marketMode: "sold_lowest", marketSource: "lowest_now" }, false)).toBe(false);
    expect(shouldNotifyCard({ marketMode: "sold_lowest", marketSource: "lowest_now" }, true)).toBe(true);
    expect(shouldNotifyCard({ marketMode: "lowest_now", marketSource: "lowest_now" }, false)).toBe(true);
  });
});
