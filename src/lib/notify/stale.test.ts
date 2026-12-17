import { describe, expect, it } from "vitest";
import { isStaleMailListing } from "./run";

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
