import { z } from "zod";

/** LINE 通知の設定（DB の settings「notify.line」） */
export const notifySettingsSchema = z.object({
  enabled: z.boolean(),
  quiet_start_hour: z.number().int().min(0).max(24),
  quiet_end_hour: z.number().int().min(0).max(24),
  daily_message_cap: z.number().int().min(0),
  monthly_message_limit: z.number().int().min(0),
  max_items_per_message: z.number().int().min(1).max(12), // Flex のカルーセルは最大12枚
  renotify_drop_pct: z.number().min(0),
  alert_cooldown_hours: z.number().min(0),
});
export type NotifySettings = z.infer<typeof notifySettingsSchema>;

export type DealCandidate = {
  listingId: string;
  cardId: string;
  rank: "good" | "great";
  totalJpy: number;
  marketJpy: number;
  discountPct: number;
};

export type PastNotification = { listingId: string; rank: "good" | "great"; totalJpy: number };

/** 日本時間の「時」 */
export function jstHour(now: Date): number {
  return (now.getUTCHours() + 9) % 24;
}

/** 通知しない時間帯か（例 0〜7時。23〜6時のように日をまたぐ指定にも対応） */
export function isQuietHour(now: Date, s: Pick<NotifySettings, "quiet_start_hour" | "quiet_end_hour">): boolean {
  const h = jstHour(now);
  const { quiet_start_hour: a, quiet_end_hour: b } = s;
  if (a === b) return false;
  return a < b ? h >= a && h < b : h >= a || h < b;
}

/** 同じ出品を通知するのは、初めて／「かなりお得」に上がった／さらに一定%以上安くなった とき */
export function shouldNotify(c: DealCandidate, last: PastNotification | undefined, renotifyDropPct: number): boolean {
  if (!last) return true;
  if (c.rank === "great" && last.rank === "good") return true;
  return c.totalJpy <= last.totalJpy * (1 - renotifyDropPct / 100);
}

export type Decision =
  | { send: true; items: DealCandidate[]; reason: null }
  | { send: false; items: DealCandidate[]; reason: string };

/** 今回の実行で通知する出品を選ぶ（送らないときは理由を返す） */
export function selectNotifications(input: {
  candidates: DealCandidate[];
  history: PastNotification[]; // 新しい順
  now: Date;
  settings: NotifySettings;
  sentToday: number; // 今日（日本時間）送った通数
  sentThisMonth: number; // 今月送った通数
}): Decision {
  const s = input.settings;
  const lastByListing = new Map<string, PastNotification>();
  for (const h of input.history) if (!lastByListing.has(h.listingId)) lastByListing.set(h.listingId, h);

  const items = input.candidates
    .filter((c) => shouldNotify(c, lastByListing.get(c.listingId), s.renotify_drop_pct))
    .sort((a, b) => b.discountPct - a.discountPct)
    .slice(0, s.max_items_per_message);

  if (items.length === 0) return { send: false, items, reason: "新しく通知する出品はありません" };
  if (!s.enabled) return { send: false, items, reason: "通知がオフです" };
  if (isQuietHour(input.now, s)) return { send: false, items, reason: "通知しない時間帯です（あとで送ります）" };
  if (input.sentThisMonth >= s.monthly_message_limit) return { send: false, items, reason: "今月の上限に達しました" };
  if (input.sentToday >= s.daily_message_cap) return { send: false, items, reason: "今日の上限に達しました" };
  return { send: true, items, reason: null };
}

/** 日本時間の今日の0時と今月1日の0時（UTC の Date） */
export function jstDayAndMonthStart(now: Date): { dayStart: Date; monthStart: Date } {
  const j = new Date(now.getTime() + 9 * 3600e3);
  const dayStart = new Date(Date.UTC(j.getUTCFullYear(), j.getUTCMonth(), j.getUTCDate()) - 9 * 3600e3);
  const monthStart = new Date(Date.UTC(j.getUTCFullYear(), j.getUTCMonth(), 1) - 9 * 3600e3);
  return { dayStart, monthStart };
}
