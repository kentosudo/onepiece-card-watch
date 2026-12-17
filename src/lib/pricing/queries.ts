import { createClient } from "@/lib/supabase/server";
import type { FxRates } from "./effective";
import { addDays, toJstDate, type DailyPrice } from "./market";
import { COST_SETTING_KEYS, parseCostSettings, type CostSettings } from "./settings";

export type PricingContext = {
  settings: CostSettings | null;
  settingsError: string | null;
  fx: FxRates;
  fxDate: string | null;
  today: string;
};

/** 実質支払額の計算に必要な設定と為替 */
export async function loadPricingContext(): Promise<PricingContext> {
  const supabase = await createClient();
  const [s, f] = await Promise.all([
    supabase.from("settings").select("key, value").in("key", COST_SETTING_KEYS),
    supabase.from("fx_rates").select("date, base, rate").eq("quote", "JPY").order("date", { ascending: false }).limit(100),
  ]);
  let settings: CostSettings | null = null;
  let settingsError: string | null = null;
  try {
    settings = parseCostSettings(s.data ?? []);
  } catch (e) {
    settingsError = e instanceof Error ? e.message : "設定を読めませんでした";
  }
  const fx: FxRates = {};
  let fxDate: string | null = null;
  for (const r of f.data ?? []) {
    if (!(r.base in fx)) fx[r.base] = Number(r.rate);
    if (!fxDate || r.date > fxDate) fxDate = r.date;
  }
  return { settings, settingsError, fx, fxDate, today: toJstDate(new Date()) };
}

/** 日次価格（1000件ずつ読む） */
export async function loadDailyPrices(opts: { cardId?: string; days: number; today: string }): Promise<(DailyPrice & { cardId: string })[]> {
  const supabase = await createClient();
  const from = addDays(opts.today, -(opts.days - 1));
  const out: (DailyPrice & { cardId: string })[] = [];
  for (let page = 0; page < 50; page++) {
    let q = supabase
      .from("listing_daily_prices")
      .select("listing_id, card_id, date, total_jpy")
      .gte("date", from)
      .order("date")
      .order("listing_id")
      .range(page * 1000, page * 1000 + 999);
    if (opts.cardId) q = q.eq("card_id", opts.cardId);
    const { data, error } = await q;
    if (error) throw new Error("価格の履歴を読み込めませんでした");
    for (const r of data ?? []) out.push({ listingId: r.listing_id, cardId: r.card_id, date: r.date, totalJpy: r.total_jpy });
    if (!data || data.length < 1000) break;
  }
  return out;
}

/** 「これは別物」に指定した出品のID */
export async function loadExcludedListingIds(cardId?: string): Promise<Set<string>> {
  const supabase = await createClient();
  let q = supabase.from("listings").select("id").eq("is_excluded", true).limit(5000);
  if (cardId) q = q.eq("card_id", cardId);
  const { data } = await q;
  return new Set((data ?? []).map((r) => r.id as string));
}
