/**
 * お得な出品を LINE で知らせる処理の本体。scripts/notify-line.ts（毎時）と、スニダンのメール取り込み（届いたとき）から使う。
 */
import { activeOrRecentSoldFilter } from "../listings/filters";
import type { SupabaseClient } from "@supabase/supabase-js";
import { buildDealMessage, type DealMessageItem } from "./flex";
import { pushLine } from "./line";
import { jstDayAndMonthStart, notifySettingsSchema, selectNotifications, type DealCandidate, type PastNotification } from "./select";
import { addDays, toJstDate, type DailyPrice } from "../pricing/market";
import { parseCostSettings } from "../pricing/settings";
import { evaluateCard, type CardSummary, type SummaryListing } from "../pricing/summary";

const SITE_NAMES: Record<string, string> = { ebay: "eBay", mercari: "メルカリ", snkrdunk: "スニダン" };

/** 設定を key → value の形で読む */
export async function loadSettingsMap(db: SupabaseClient, userId: string, gameId: string): Promise<Map<string, unknown>> {
  const { data, error } = await db.from("settings").select("key, value").eq("user_id", userId).eq("game_id", gameId);
  if (error) throw new Error(`設定を読めませんでした: ${error.message}`);
  return new Map((data ?? []).map((r) => [r.key as string, r.value]));
}

/** 通知の送り先（Webhook で登録した ID。なければ環境変数） */
export function lineRecipient(settings: Map<string, unknown>): string | null {
  const v = settings.get("notify.line_user_id");
  if (typeof v === "string" && v.startsWith("U")) return v;
  return process.env.LINE_TO_USER_ID || null;
}

export type NotifyCard = { id: string; user_id: string; game_id: string; name: string; card_number: string; variant: string; image_url: string | null; alert_threshold_pct: number | null };
type ListingRow = SummaryListing & { card_id: string; url: string; image_url: string | null; last_seen_at: string };

export async function latestFx(db: SupabaseClient) {
  const { data } = await db.from("fx_rates").select("date, base, rate").eq("quote", "JPY").order("date", { ascending: false }).limit(100);
  const fx: Record<string, number> = {};
  for (const r of data ?? []) if (!(r.base in fx)) fx[r.base] = Number(r.rate);
  return fx;
}

async function selectAll<T>(build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let page = 0; page < 50; page++) {
    const { data, error } = await build(page * 1000, page * 1000 + 999);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

export type NotifyOptions = { dryRun?: boolean; token?: string; appUrl: string; log?: (msg: string) => void };

/** 1人分: お得な出品を集め、設定（時間帯・上限・同じ出品の再通知）に従って LINE に1通まとめて送る */
export async function runNotifyForUser(db: SupabaseClient, userId: string, gameId: string, cards: NotifyCard[], opts: NotifyOptions) {
  const log = opts.log ?? console.log;
  const APP_URL = opts.appUrl.replace(/\/$/, "");
  const DRY_RUN = !!opts.dryRun;
  const settingsMap = await loadSettingsMap(db, userId, gameId);
  const cost = parseCostSettings([...settingsMap].map(([key, value]) => ({ key, value })));
  const notify = notifySettingsSchema.safeParse(settingsMap.get("notify.line"));
  if (!notify.success) throw new Error("設定「notify.line」が見つからないか、形が正しくありません");
  const now = new Date();
  const today = toJstDate(now);
  const fx = await latestFx(db);
  const rules = cost["deal.rules"];
  const snkMail = settingsMap.get("snkrdunk.mail") as { notify_max_age_minutes?: number } | undefined;
  const snkrdunkMaxAgeMin = snkMail?.notify_max_age_minutes ?? 60;

  const listings = await selectAll<ListingRow>((a, b) =>
    db.from("listings")
      .select("id, card_id, site, url, image_url, price, currency, shipping_cost, shipping_currency, import_charges, import_charges_currency, status, is_excluded, status_changed_at, last_seen_at")
      .eq("user_id", userId).eq("game_id", gameId).or(activeOrRecentSoldFilter(now)).order("id").range(a, b),
  );
  const daily = await selectAll<{ listing_id: string; card_id: string; date: string; total_jpy: number }>((a, b) =>
    db.from("listing_daily_prices").select("listing_id, card_id, date, total_jpy")
      .eq("user_id", userId).gte("date", addDays(today, -(rules.market_days - 1))).order("date").order("listing_id").range(a, b),
  );
  const { data: excludedRows } = await db.from("listings").select("id").eq("user_id", userId).eq("is_excluded", true).limit(5000);
  const excluded = new Set((excludedRows ?? []).map((r) => r.id as string));

  // お得な出品を集める
  const candidates: (DealCandidate & { item: DealMessageItem })[] = [];
  for (const card of cards) {
    const cardListings = listings.filter((l) => l.card_id === card.id);
    if (!cardListings.some((l) => l.status === "active")) continue;
    const cardDaily: DailyPrice[] = daily.filter((d) => d.card_id === card.id).map((d) => ({ listingId: d.listing_id, date: d.date, totalJpy: d.total_jpy }));
    const { evaluations, summary } = evaluateCard({ listings: cardListings, daily: cardDaily, excludedIds: excluded, settings: cost, fx, thresholdPct: card.alert_threshold_pct, today });
    if (!shouldNotifyCard(summary, rules.notify_on_fallback)) continue; // 相場が代用（今の最安値）のカードは通知しない
    for (const l of cardListings) {
      if (isStaleMailListing(l, snkrdunkMaxAgeMin, now)) continue; // 古いお知らせメールの出品は通知しない（もう売れている可能性が高い）
      const ev = evaluations.get(l.id);
      if (!ev?.rank || ev.effective.totalJpy === null || ev.marketJpy === null || ev.discountPct === null) continue;
      candidates.push({
        listingId: l.id, cardId: card.id, rank: ev.rank, totalJpy: ev.effective.totalJpy, marketJpy: ev.marketJpy, discountPct: ev.discountPct,
        item: {
          cardName: card.name, cardNumber: card.card_number, variant: card.variant, site: SITE_NAMES[l.site] ?? l.site,
          rank: ev.rank, totalJpy: ev.effective.totalJpy, marketJpy: ev.marketJpy, discountPct: ev.discountPct,
          listingUrl: l.url, appUrl: `${APP_URL}/cards/${card.id}`, imageUrl: l.image_url ?? card.image_url,
        },
      });
    }
  }

  // 通知済み・今日/今月の通数
  const { data: hist } = await db.from("notified_listings").select("listing_id, rank, total_jpy")
    .eq("user_id", userId).gte("notified_at", new Date(Date.now() - 90 * 86400e3).toISOString())
    .order("notified_at", { ascending: false }).limit(5000);
  const history: PastNotification[] = (hist ?? []).map((h) => ({ listingId: h.listing_id, rank: h.rank, totalJpy: h.total_jpy }));
  const { dayStart, monthStart } = jstDayAndMonthStart(now);
  const count = async (since: Date) => {
    const { count: c } = await db.from("line_messages").select("id", { count: "exact", head: true })
      .eq("user_id", userId).eq("status", "sent").gte("sent_at", since.toISOString());
    return c ?? 0;
  };
  const [sentToday, sentThisMonth] = await Promise.all([count(dayStart), count(monthStart)]);

  const decision = selectNotifications({ candidates, history, now, settings: notify.data, sentToday, sentThisMonth });
  log(`お得な出品 ${candidates.length}件 → 通知候補 ${decision.items.length}件（今日 ${sentToday}通・今月 ${sentThisMonth}通）`);
  if (!decision.send) {
    log(`送りません: ${decision.reason}`);
    return { sent: 0 };
  }
  const items = decision.items.map((d) => candidates.find((c) => c.listingId === d.listingId)!);
  for (const i of items) log(`  ${i.item.site} ${i.item.cardNumber} 実質¥${i.totalJpy}（−${i.discountPct.toFixed(1)}%）`);
  if (DRY_RUN) return { sent: 0 };

  const token = opts.token;
  const to = lineRecipient(settingsMap);
  if (!token || !to) {
    log("LINE の設定（アクセストークン・送り先）がまだないため送りません");
    return { sent: 0 };
  }

  let status: "sent" | "failed" = "sent";
  let summary = items.map((i) => `${i.item.cardNumber} −${Math.floor(i.discountPct)}%`).join(", ");
  try {
    await pushLine(token, to, [buildDealMessage(items.map((i) => i.item))]);
  } catch (e) {
    status = "failed";
    summary = e instanceof Error ? e.message : String(e);
    log(summary);
  }
  const { data: msg } = await db.from("line_messages")
    .insert({ user_id: userId, game_id: gameId, kind: "deal", status, item_count: items.length, summary: summary.slice(0, 500) })
    .select("id").single();
  if (status === "sent") {
    await db.from("notified_listings").insert(items.map((i) => ({
      user_id: userId, game_id: gameId, listing_id: i.listingId, card_id: i.cardId, line_message_id: msg?.id ?? null,
      rank: i.rank, total_jpy: i.totalJpy, market_jpy: i.marketJpy, discount_pct: Math.round(i.discountPct * 100) / 100,
    })));
    log(`LINE に ${items.length}件を送りました`);
    return { sent: items.length };
  }
  throw new Error(`LINE に送れませんでした: ${summary}`);
}


/** スニダンのお知らせメールから取り込んだ出品で、メールが maxAgeMin 分より古いものは通知しない */
export function isStaleMailListing(l: { site: string; last_seen_at: string }, maxAgeMin: number, now: Date): boolean {
  if (l.site !== "snkrdunk") return false;
  return now.getTime() - new Date(l.last_seen_at).getTime() > maxAgeMin * 60e3;
}

/** 相場を「売れた価格」にしているのに記録がなく代用中のカードは、設定で許したときだけ通知する */
export function shouldNotifyCard(summary: Pick<CardSummary, "marketMode" | "marketSource">, notifyOnFallback: boolean): boolean {
  if (summary.marketMode !== "sold_lowest") return true;
  return summary.marketSource === "sold" || notifyOnFallback;
}
