/**
 * 販売中の出品の実質支払額（円）を計算し、今日（日本時間）の日次価格として記録する。
 * 同じ日に何度動かしても「その日に見た一番安い額」が残る。各サイトの取得のあとに動かす。
 *   npm run record:daily
 *   npm run record:daily -- --dry-run
 * 必要な環境変数: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { computeEffectivePrice, type FxRates, type PricedListing } from "../src/lib/pricing/effective";
import { toJstDate } from "../src/lib/pricing/market";
import { COST_SETTING_KEYS, parseCostSettings } from "../src/lib/pricing/settings";
import { recordPortfolioSnapshots } from "./lib/portfolio-snapshot";

const DRY_RUN = process.argv.includes("--dry-run");

type Row = PricedListing & { id: string; user_id: string; game_id: string; card_id: string };

function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) {
    console.error(`環境変数 ${name} がありません（.env.local または GitHub Secrets に設定してください）`);
    process.exit(1);
  }
  return v;
}

/** 通貨ごとの一番新しいレート */
export async function latestFx(db: SupabaseClient): Promise<FxRates> {
  const { data, error } = await db
    .from("fx_rates")
    .select("date, base, rate")
    .eq("quote", "JPY")
    .order("date", { ascending: false })
    .limit(200);
  if (error) throw new Error(`為替を読めませんでした: ${error.message}`);
  const fx: FxRates = {};
  for (const r of data ?? []) if (!(r.base in fx)) fx[r.base] = Number(r.rate);
  return fx;
}

/**
 * スニダンはメールで「出品された」ことしか分からないため、設定 snkrdunk.mail.active_days 日たった出品は
 * 売れたか取り下げられたとみなして相場・通知の対象から外す（removed）。
 */
async function expireSnkrdunk(db: SupabaseClient) {
  const { data: rows } = await db.from("settings").select("user_id, game_id, value").eq("key", "snkrdunk.mail");
  for (const r of rows ?? []) {
    const days = Number((r.value as { active_days?: number })?.active_days ?? 3);
    const cutoff = new Date(Date.now() - days * 86400e3).toISOString();
    const { data, error } = await db.from("listings")
      .update({ status: "removed", status_changed_at: new Date().toISOString() })
      .eq("user_id", r.user_id).eq("game_id", r.game_id).eq("site", "snkrdunk").eq("status", "active").lt("last_seen_at", cutoff)
      .select("id");
    if (error) throw new Error(`スニダンの古い出品を整理できませんでした: ${error.message}`);
    if (data?.length) console.log(`スニダン: ${days}日たった出品 ${data.length}件を「なくなった」にしました`);
  }
}

async function main() {
  const db = createClient(requireEnv("NEXT_PUBLIC_SUPABASE_URL"), requireEnv("SUPABASE_SECRET_KEY"), {
    auth: { persistSession: false },
  });
  const today = toJstDate(new Date());
  if (!DRY_RUN) await expireSnkrdunk(db);
  const fx = await latestFx(db);
  if (Object.keys(fx).length === 0) console.warn("為替レートがまだありません（先に npm run fetch:fx を動かしてください）");

  // 1000件ずつ読む
  const rows: Row[] = [];
  for (let page = 0; page < 50; page++) {
    const { data, error } = await db
      .from("listings")
      .select("id, user_id, game_id, card_id, site, price, currency, shipping_cost, shipping_currency, import_charges, import_charges_currency")
      .eq("status", "active")
      .order("id")
      .range(page * 1000, page * 1000 + 999);
    if (error) throw new Error(`出品を読めませんでした: ${error.message}`);
    rows.push(...((data ?? []) as Row[]));
    if (!data || data.length < 1000) break;
  }

  // ユーザー・ゲームごとに設定を読んで計算する
  const groups = new Map<string, Row[]>();
  for (const r of rows) {
    const k = `${r.user_id}|${r.game_id}`;
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }

  let saved = 0;
  let skipped = 0;
  for (const [k, group] of groups) {
    const [userId, gameId] = k.split("|");
    const { data: settingRows, error: sErr } = await db
      .from("settings")
      .select("key, value")
      .eq("user_id", userId)
      .eq("game_id", gameId)
      .in("key", COST_SETTING_KEYS);
    if (sErr) throw new Error(`設定を読めませんでした: ${sErr.message}`);
    const settings = parseCostSettings(settingRows ?? []);

    // 今日すでに記録した額（安いほうを残す）
    const ids = group.map((r) => r.id);
    const existing = new Map<string, number>();
    for (let i = 0; i < ids.length; i += 200) {
      const { data } = await db
        .from("listing_daily_prices")
        .select("listing_id, total_jpy")
        .eq("date", today)
        .in("listing_id", ids.slice(i, i + 200));
      for (const e of data ?? []) existing.set(e.listing_id, e.total_jpy);
    }

    const upserts = [];
    for (const r of group) {
      const p = computeEffectivePrice(r, fx, settings);
      if (p.totalJpy === null) {
        skipped++;
        continue;
      }
      const prev = existing.get(r.id);
      const total = prev === undefined ? p.totalJpy : Math.min(prev, p.totalJpy);
      upserts.push({
        listing_id: r.id, date: today, user_id: r.user_id, game_id: r.game_id, card_id: r.card_id,
        site: r.site, total_jpy: total, updated_at: new Date().toISOString(),
      });
    }
    if (!DRY_RUN && upserts.length) {
      for (let i = 0; i < upserts.length; i += 500) {
        const { error: uErr } = await db
          .from("listing_daily_prices")
          .upsert(upserts.slice(i, i + 500), { onConflict: "listing_id,date" });
        if (uErr) throw new Error(`日次価格を保存できませんでした: ${uErr.message}`);
      }
    }
    saved += upserts.length;
  }
  console.log(`${today}: ${saved}件を記録${DRY_RUN ? "（dry-run なので保存していません）" : ""}、計算できず ${skipped}件`);

  // 所有カードの評価額（相場ベース）も1日1行記録する
  await recordPortfolioSnapshots(db, fx, today, DRY_RUN);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
