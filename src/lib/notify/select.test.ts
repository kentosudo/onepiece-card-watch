import { describe, expect, it } from "vitest";
import { isQuietHour, jstDayAndMonthStart, selectNotifications, shouldNotify, type DealCandidate, type NotifySettings } from "./select";

const S: NotifySettings = {
  enabled: true, quiet_start_hour: 0, quiet_end_hour: 7, daily_message_cap: 8, monthly_message_limit: 180,
  max_items_per_message: 2, renotify_drop_pct: 5, alert_cooldown_hours: 6,
};
const c = (id: string, discountPct: number, o: Partial<DealCandidate> = {}): DealCandidate => ({
  listingId: id, cardId: "card", rank: discountPct >= 30 ? "great" : "good", totalJpy: 80000, marketJpy: 100000, discountPct, ...o,
});
const NOON = new Date("2026-12-18T03:00:00Z"); // 日本時間 12時

describe("通知しない時間帯", () => {
  it("0〜7時は送らない", () => {
    expect(isQuietHour(new Date("2026-12-17T15:00:00Z"), S)).toBe(true); // 0時
    expect(isQuietHour(new Date("2026-12-17T21:59:00Z"), S)).toBe(true); // 6:59
    expect(isQuietHour(new Date("2026-12-17T22:00:00Z"), S)).toBe(false); // 7時
  });
  it("日をまたぐ指定（23〜6時）", () => {
    const s = { quiet_start_hour: 23, quiet_end_hour: 6 };
    expect(isQuietHour(new Date("2026-12-17T14:30:00Z"), s)).toBe(true); // 23:30
    expect(isQuietHour(new Date("2026-12-17T20:00:00Z"), s)).toBe(true); // 5時
    expect(isQuietHour(NOON, s)).toBe(false);
  });
});

describe("同じ出品の再通知", () => {
  it("初めてなら通知", () => expect(shouldNotify(c("A", 20), undefined, 5)).toBe(true));
  it("同じ値段なら通知しない", () =>
    expect(shouldNotify(c("A", 20), { listingId: "A", rank: "good", totalJpy: 80000 }, 5)).toBe(false));
  it("5%以上値下がりしたら再通知", () => {
    expect(shouldNotify(c("A", 24, { totalJpy: 76000 }), { listingId: "A", rank: "good", totalJpy: 80000 }, 5)).toBe(true);
    expect(shouldNotify(c("A", 22, { totalJpy: 76100 }), { listingId: "A", rank: "good", totalJpy: 80000 }, 5)).toBe(false);
  });
  it("「かなりお得」に上がったら再通知", () =>
    expect(shouldNotify(c("A", 31), { listingId: "A", rank: "good", totalJpy: 80000 }, 5)).toBe(true));
});

describe("今回通知する出品", () => {
  const base = { history: [], now: NOON, settings: S, sentToday: 0, sentThisMonth: 0 };
  it("お得な順に、1通の上限まで", () => {
    const d = selectNotifications({ ...base, candidates: [c("A", 16), c("B", 35), c("C", 20)] });
    expect(d.send).toBe(true);
    expect(d.items.map((i) => i.listingId)).toEqual(["B", "C"]);
  });
  it("通知済みは除く", () => {
    const d = selectNotifications({ ...base, candidates: [c("A", 16)], history: [{ listingId: "A", rank: "good", totalJpy: 80000 }] });
    expect(d).toMatchObject({ send: false, reason: "新しく通知する出品はありません" });
  });
  it("夜中・上限・オフのときは送らない", () => {
    const cand = [c("A", 16)];
    expect(selectNotifications({ ...base, candidates: cand, now: new Date("2026-12-17T16:00:00Z") }).send).toBe(false);
    expect(selectNotifications({ ...base, candidates: cand, sentToday: 8 }).reason).toBe("今日の上限に達しました");
    expect(selectNotifications({ ...base, candidates: cand, sentThisMonth: 180 }).reason).toBe("今月の上限に達しました");
    expect(selectNotifications({ ...base, candidates: cand, settings: { ...S, enabled: false } }).reason).toBe("通知がオフです");
  });
});

describe("日本時間の日・月の区切り", () => {
  it("12/18 0:30（日本時間）", () => {
    const { dayStart, monthStart } = jstDayAndMonthStart(new Date("2026-12-17T15:30:00Z"));
    expect(dayStart.toISOString()).toBe("2026-12-17T15:00:00.000Z");
    expect(monthStart.toISOString()).toBe("2026-11-30T15:00:00.000Z");
  });
});
