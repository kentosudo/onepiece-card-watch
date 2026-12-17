import { z } from "zod";

/**
 * ポートフォリオの計算（評価額・手取り見込み・損益）。
 * 手数料などの数値は DB の設定（sell.*）から受け取り、ここには直書きしない。
 */

export const sellSettingsSchema = z.object({
  "sell.snkrdunk": z.object({
    fee_pct: z.number().min(0).max(100),
    payout_fee_jpy_under_30000: z.number().min(0),
    payout_fee_jpy_30000_or_more: z.number().min(0),
  }),
  "sell.mercari": z.object({
    fee_pct: z.number().min(0).max(100),
    payout_fee_jpy: z.number().min(0),
  }),
  "sell.default_site": z.enum(["snkrdunk", "mercari"]),
});
export type SellSettings = z.infer<typeof sellSettingsSchema>;
export const SELL_SETTING_KEYS = Object.keys(sellSettingsSchema.shape) as (keyof SellSettings)[];

export function parseSellSettings(rows: { key: string; value: unknown }[]): SellSettings {
  const obj: Record<string, unknown> = {};
  for (const r of rows) obj[r.key] = r.value;
  const result = sellSettingsSchema.safeParse(obj);
  if (!result.success) {
    const keys = [...new Set(result.error.issues.map((i) => String(i.path[0])))].join("、");
    throw new Error(`設定（${keys}）が見つからないか、形が正しくありません`);
  }
  return result.data;
}

export type SellSite = "snkrdunk" | "mercari";
export const SELL_SITE_LABELS: Record<string, string> = { snkrdunk: "スニダン", mercari: "メルカリ", ebay: "eBay", other: "その他" };

/** 1枚をその値段で売ったときの手数料（販売手数料＋振込手数料）。分からない売却先は null */
export function sellFees(priceJpy: number, site: string, s: SellSettings): number | null {
  if (site === "snkrdunk") {
    const c = s["sell.snkrdunk"];
    const payout = priceJpy >= 30000 ? c.payout_fee_jpy_30000_or_more : c.payout_fee_jpy_under_30000;
    return Math.round((priceJpy * c.fee_pct) / 100) + payout;
  }
  if (site === "mercari") {
    const c = s["sell.mercari"];
    return Math.round((priceJpy * c.fee_pct) / 100) + c.payout_fee_jpy;
  }
  return null;
}

/** 売ったときの手取り見込み（1枚）。手数料が分からなければ null */
export function netProceeds(priceJpy: number, site: string, s: SellSettings): number | null {
  const fees = sellFees(priceJpy, site, s);
  return fees === null ? null : Math.max(0, priceJpy - fees);
}

export type Holding = {
  id: string;
  card_id: string;
  quantity: number;
  purchase_price_jpy: number;
  status: "holding" | "sold";
  sold_price_jpy: number | null;
  sold_fees_jpy: number | null;
  sold_site: string | null;
};

export type HoldingValuation = {
  costJpy: number; // 取得額（枚数分）
  valueJpy: number | null; // 評価額（相場×枚数）。所有中のみ
  netJpy: number | null; // 手取り見込み（枚数分）
  pnlJpy: number | null; // 損益（所有中=含み損益、売却済み=確定損益）
  pnlPct: number | null;
  realized: boolean;
};

/**
 * 1行分の評価。
 * - 所有中: 評価額 = 相場、手取り見込み = 相場から売却先（設定の既定）の手数料を引いた額、含み損益 = 手取り見込み − 取得額
 * - 売却済み: 確定損益 = 売値 − 手数料（実績、なければ売却先の設定で見積もり） − 取得額
 */
export function valueHolding(h: Holding, marketJpy: number | null, s: SellSettings): HoldingValuation {
  const q = h.quantity;
  const costJpy = h.purchase_price_jpy * q;
  if (h.status === "sold" && h.sold_price_jpy !== null) {
    const fees = h.sold_fees_jpy ?? sellFees(h.sold_price_jpy, h.sold_site ?? s["sell.default_site"], s) ?? 0;
    const net = Math.max(0, h.sold_price_jpy - fees) * q;
    const pnl = net - costJpy;
    return { costJpy, valueJpy: null, netJpy: net, pnlJpy: pnl, pnlPct: costJpy > 0 ? (pnl / costJpy) * 100 : null, realized: true };
  }
  if (marketJpy === null) return { costJpy, valueJpy: null, netJpy: null, pnlJpy: null, pnlPct: null, realized: false };
  const netOne = netProceeds(marketJpy, s["sell.default_site"], s);
  const net = netOne === null ? null : netOne * q;
  const pnl = net === null ? null : net - costJpy;
  return {
    costJpy,
    valueJpy: marketJpy * q,
    netJpy: net,
    pnlJpy: pnl,
    pnlPct: pnl !== null && costJpy > 0 ? (pnl / costJpy) * 100 : null,
    realized: false,
  };
}

export type PortfolioSummary = {
  holdingCount: number; // 所有中の枚数
  valuedCount: number; // 評価できた枚数
  costJpy: number; // 所有中の取得額
  valuedCostJpy: number; // 評価できた分の取得額（含み損益の計算に使う）
  valueJpy: number;
  netJpy: number;
  unrealizedPnlJpy: number;
  realizedPnlJpy: number;
  soldCount: number;
};

export function summarize(rows: { holding: Holding; valuation: HoldingValuation }[]): PortfolioSummary {
  const s: PortfolioSummary = { holdingCount: 0, valuedCount: 0, costJpy: 0, valuedCostJpy: 0, valueJpy: 0, netJpy: 0, unrealizedPnlJpy: 0, realizedPnlJpy: 0, soldCount: 0 };
  for (const { holding: h, valuation: v } of rows) {
    if (v.realized) {
      s.soldCount += h.quantity;
      s.realizedPnlJpy += v.pnlJpy ?? 0;
      continue;
    }
    s.holdingCount += h.quantity;
    s.costJpy += v.costJpy;
    if (v.valueJpy !== null && v.netJpy !== null && v.pnlJpy !== null) {
      s.valuedCount += h.quantity;
      s.valuedCostJpy += v.costJpy;
      s.valueJpy += v.valueJpy;
      s.netJpy += v.netJpy;
      s.unrealizedPnlJpy += v.pnlJpy;
    }
  }
  return s;
}

/** CSV の1セル（カンマ・改行・引用符を含むときは "" で囲む。先頭が = などなら表計算ソフトの数式にならないよう ' を付ける） */
export function csvCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(header: string[], rows: unknown[][]): string {
  // Excel で文字化けしないよう先頭に BOM を付ける
  return "﻿" + [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
