import { z } from "zod";

/**
 * 実質支払額・お得判定に使う設定値（DB の settings テーブル）。
 * 数値はコードに持たず、すべて DB から読む。足りない設定があればエラーにする。
 */
export const costSettingsSchema = z.object({
  "cost.ebay": z.object({
    card_fx_fee_pct: z.number().min(0),
    default_shipping_usd: z.number().min(0).nullable(),
  }),
  "cost.import_tax": z.object({
    taxable_ratio: z.number().min(0).max(1),
    exempt_limit_jpy: z.number().min(0),
    duty_pct: z.number().min(0),
    consumption_tax_pct: z.number().min(0),
    handling_fee_jpy: z.number().min(0),
  }),
  "cost.mercari": z.object({
    payment_fee_jpy: z.number().min(0),
    default_shipping_jpy: z.number().min(0),
  }),
  "cost.snkrdunk": z.object({
    buyer_fee_pct: z.number().min(0),
    shipping_jpy: z.number().min(0),
  }),
  "deal.rules": z.object({
    default_threshold_pct: z.number().min(0).max(100),
    great_multiplier: z.number().min(1),
    market_days: z.number().int().min(1),
    min_days: z.number().int().min(1),
    level_days: z.number().int().min(1),
    change_days: z.number().int().min(1),
    /**
     * 相場の決め方:
     *  sold_lowest = 直近 sold_days 日に売れた価格の最安値（売れた記録がなければ lowest_now で代用）
     *  lowest_now  = 3サイトの今の最安値（判定する出品自身は除く）
     *  median      = 直近の日次最安値の中央値
     */
    market_mode: z.enum(["sold_lowest", "lowest_now", "median"]).default("median"),
    sold_days: z.number().int().min(1).default(30),
    /** sold_lowest で売れた記録がなく「今の最安値」で代用しているカードも LINE 通知するか（false = 画面表示だけ） */
    notify_on_fallback: z.boolean().default(false),
  }),
});

export type CostSettings = z.infer<typeof costSettingsSchema>;
export const COST_SETTING_KEYS = Object.keys(costSettingsSchema.shape) as (keyof CostSettings)[];

/** settings の行（key, value）の配列から、必要な設定をまとめて取り出す */
export function parseCostSettings(rows: { key: string; value: unknown }[]): CostSettings {
  const obj: Record<string, unknown> = {};
  for (const r of rows) obj[r.key] = r.value;
  const result = costSettingsSchema.safeParse(obj);
  if (!result.success) {
    const keys = [...new Set(result.error.issues.map((i) => String(i.path[0])))].join("、");
    throw new Error(`設定（${keys}）が見つからないか、形が正しくありません`);
  }
  return result.data;
}
