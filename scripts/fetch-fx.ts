/**
 * 為替レート（外貨 → 円）を取得して fx_rates に保存する。1日1回動かす。
 *   npm run fetch:fx
 *   npm run fetch:fx -- --dry-run
 * 取得先: Frankfurter（無料・キー不要。中央銀行の参考レート）https://frankfurter.dev/
 * 必要な環境変数: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY
 */
import { createClient } from "@supabase/supabase-js";

const DRY_RUN = process.argv.includes("--dry-run");
// 出品で使われそうな通貨（増やしたいときはここに足す）
const CURRENCIES = ["USD", "EUR", "GBP", "CAD", "AUD"];
const API = "https://api.frankfurter.dev/v2/rates";

type Rate = { date: string; base: string; quote: string; rate: number };

function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) {
    console.error(`環境変数 ${name} がありません（.env.local または GitHub Secrets に設定してください）`);
    process.exit(1);
  }
  return v;
}

async function fetchRate(base: string): Promise<Rate> {
  const res = await fetch(`${API}?base=${base}&quotes=JPY`, { headers: { "User-Agent": "onepiece-card-watch (personal)" } });
  if (!res.ok) throw new Error(`為替の取得に失敗しました（${base}・HTTP ${res.status}）`);
  const data = (await res.json()) as Rate[];
  const r = data.find((d) => d.quote === "JPY");
  if (!r || !(r.rate > 0)) throw new Error(`為替の形が想定と違います（${base}）`);
  return r;
}

async function main() {
  const rates: Rate[] = [];
  for (const c of CURRENCIES) {
    rates.push(await fetchRate(c));
    await new Promise((r) => setTimeout(r, 500));
  }
  for (const r of rates) console.log(`${r.date} 1 ${r.base} = ${r.rate} 円`);
  if (DRY_RUN) return;

  const db = createClient(requireEnv("NEXT_PUBLIC_SUPABASE_URL"), requireEnv("SUPABASE_SECRET_KEY"), {
    auth: { persistSession: false },
  });
  const { error } = await db
    .from("fx_rates")
    .upsert(rates.map((r) => ({ ...r, source: "frankfurter", fetched_at: new Date().toISOString() })), {
      onConflict: "date,base,quote",
    });
  if (error) throw new Error(`為替を保存できませんでした: ${error.message}`);
  console.log(`${rates.length}件を保存しました`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
