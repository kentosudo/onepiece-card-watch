import type { CostSettings } from "./settings";

/** 実質支払額の計算に必要な出品の情報 */
export type PricedListing = {
  site: "ebay" | "mercari" | "snkrdunk";
  price: number;
  currency: string;
  shipping_cost: number | null;
  shipping_currency: string | null;
  import_charges: number | null;
  import_charges_currency: string | null;
};

/** 通貨 → 円のレート（例 { USD: 162.0 }）。円は 1 として扱う */
export type FxRates = Record<string, number>;

export type EffectivePrice = {
  /** 実質支払額（円・整数）。計算できないときは null */
  totalJpy: number | null;
  item: number; // 商品代（円）
  shipping: number | null; // 送料（円）。不明なら null
  importTax: number; // 関税・消費税・通関料（円）
  fees: number; // 手数料（円）
  /** 関税を eBay の表示から取ったか、ルールで見積もったか */
  importTaxSource: "site" | "estimate" | "none";
  /** 計算できなかった理由など（画面にそのまま出す） */
  notes: string[];
};

function toJpy(amount: number, currency: string | null, fx: FxRates): number | null {
  const cur = (currency ?? "JPY").toUpperCase();
  if (cur === "JPY") return amount;
  const rate = fx[cur];
  return rate ? amount * rate : null;
}

/** 個人輸入の関税・消費税の見積もり（円）。課税価格 =（商品代×割合＋送料）、免税ライン以下なら 0 */
export function estimateImportTax(itemJpy: number, shippingJpy: number, rule: CostSettings["cost.import_tax"]): number {
  const taxable = itemJpy * rule.taxable_ratio + shippingJpy;
  if (taxable <= rule.exempt_limit_jpy) return 0;
  const duty = taxable * (rule.duty_pct / 100);
  const consumption = (taxable + duty) * (rule.consumption_tax_pct / 100);
  return duty + consumption + rule.handling_fee_jpy;
}

/** 出品1件の実質支払額（商品代＋送料＋手数料＋関税・消費税）を円で計算する */
export function computeEffectivePrice(listing: PricedListing, fx: FxRates, s: CostSettings): EffectivePrice {
  const notes: string[] = [];
  const item = toJpy(listing.price, listing.currency, fx);
  if (item === null) {
    return {
      totalJpy: null, item: 0, shipping: null, importTax: 0, fees: 0, importTaxSource: "none",
      notes: [`${listing.currency} の為替レートがまだありません`],
    };
  }

  if (listing.site === "ebay") {
    const c = s["cost.ebay"];
    let shipping: number | null = null;
    if (listing.shipping_cost !== null) {
      shipping = toJpy(listing.shipping_cost, listing.shipping_currency ?? listing.currency, fx);
    } else if (c.default_shipping_usd !== null) {
      shipping = toJpy(c.default_shipping_usd, "USD", fx);
      notes.push("送料は設定の目安額");
    }
    if (shipping === null) {
      return { totalJpy: null, item, shipping: null, importTax: 0, fees: 0, importTaxSource: "none", notes: ["送料が不明のため計算できません"] };
    }

    // 関税: eBay が出していればそれ（カードで一緒に払う）、なければルールで見積もり（受け取り時に払う）
    let importTax = 0;
    let importTaxSource: EffectivePrice["importTaxSource"] = "none";
    let paidByCard = item + shipping;
    if (listing.import_charges !== null) {
      const v = toJpy(listing.import_charges, listing.import_charges_currency ?? listing.currency, fx);
      if (v !== null) {
        importTax = v;
        importTaxSource = "site";
        paidByCard += v;
      }
    }
    if (importTaxSource === "none") {
      importTax = estimateImportTax(item, shipping, s["cost.import_tax"]);
      importTaxSource = importTax > 0 ? "estimate" : "none";
      if (importTax > 0) notes.push("関税・消費税は見積もり");
    }
    const fees = paidByCard * (c.card_fx_fee_pct / 100);
    return { totalJpy: Math.round(item + shipping + importTax + fees), item, shipping, importTax, fees, importTaxSource, notes };
  }

  if (listing.site === "mercari") {
    const c = s["cost.mercari"];
    const shipping = listing.shipping_cost !== null ? (toJpy(listing.shipping_cost, listing.shipping_currency, fx) ?? 0) : c.default_shipping_jpy;
    const fees = c.payment_fee_jpy;
    return { totalJpy: Math.round(item + shipping + fees), item, shipping, importTax: 0, fees, importTaxSource: "none", notes };
  }

  // スニダン
  const c = s["cost.snkrdunk"];
  const fees = item * (c.buyer_fee_pct / 100);
  const shipping = c.shipping_jpy;
  return { totalJpy: Math.round(item + shipping + fees), item, shipping, importTax: 0, fees, importTaxSource: "none", notes };
}
