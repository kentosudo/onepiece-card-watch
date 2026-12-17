/**
 * メルカリの公開の検索結果ページ（ログインしない）から読み取った値を整える。
 * ページの読み取り自体は scripts/fetch-mercari.ts（Playwright）が行い、ここは純粋な計算だけ。
 */
import type { NormalizedListing } from "../ebay/normalize";

export type MercariSearchSettings = {
  enabled: boolean;
  query_template: string; // 例 "{card_number} PSA10"
  sort: string; // price
  order: string; // asc
  wait_seconds: number; // リクエストの間隔（5秒以上）
  rotation_hours: number; // 各カードを何時間に1回見るか
  max_items: number; // 1回の検索で読む最大件数
  price_min_jpy?: number | null; // これより安い出品は検索しない（通常版の安い鑑定品で埋まらないように）
  usd_markup_pct?: number | null; // 海外表示の US$ がメルカリ独自レートで割高になっている分（%）。円に戻すときに差し引く
  sold_enabled?: boolean | null; // 売り切れ（売れた価格）も読むか。相場に使う。未設定なら読む
};

/** ページから取り出した生の値 */
export type RawMercariItem = { href: string; text: string; alt: string | null; img: string | null };

/**
 * 検索ページの URL。sold = 売り切れの検索（新しく出品された順。売れた価格を相場に使う）
 */
export function buildSearchUrl(cardNumber: string, s: MercariSearchSettings, kind: "on_sale" | "sold" = "on_sale"): string {
  const q = s.query_template.replace("{card_number}", cardNumber);
  const p =
    kind === "sold"
      ? new URLSearchParams({ keyword: q, status: "sold_out", sort: "created_time", order: "desc" })
      : new URLSearchParams({ keyword: q, status: "on_sale", sort: s.sort, order: s.order });
  if (s.price_min_jpy) p.set("price_min", String(Math.floor(s.price_min_jpy)));
  return `https://jp.mercari.com/search?${p.toString()}`;
}

/** 「¥ 34,000」「¥34,000」などから金額を取り出す */
export function parseYen(text: string): number | null {
  const m = /[¥￥]\s*([\d,]+)/.exec(text);
  if (!m) return null;
  const v = Number(m[1].replace(/,/g, ""));
  return Number.isFinite(v) && v > 0 ? v : null;
}

/**
 * 表示価格を円にする。日本から見ると「¥」、海外（GitHub の実行環境は米国）から見ると
 * メルカリが換算した「US$」で表示されるため、US$ はこちらの為替レートで円に戻す（目安・数%ずれることがある）。
 * 所在地を偽って円表示にさせることはしない。
 */
export function parseMercariPrice(text: string, usdJpy: number | null, usdMarkupPct = 0): { jpy: number; converted: boolean } | null {
  const yen = parseYen(text);
  if (yen !== null) return { jpy: yen, converted: false };
  const m = /US\$\s*([\d,]+(?:\.\d+)?)/.exec(text);
  if (!m || !usdJpy) return null;
  const usd = Number(m[1].replace(/,/g, ""));
  return Number.isFinite(usd) && usd > 0 ? { jpy: Math.round((usd * usdJpy) / (1 + usdMarkupPct / 100)), converted: true } : null;
}

/** 換算した価格どうしの小さな差（為替の動き）は「値段が変わった」とみなさない */
export function isPriceChanged(oldJpy: number, newJpy: number, converted: boolean, tolerancePct = 2): boolean {
  if (!converted) return oldJpy !== newJpy;
  return Math.abs(newJpy - oldJpy) / Math.max(1, oldJpy) * 100 > tolerancePct;
}

/** サムネイルの代替テキスト「〇〇のサムネイル」→ タイトル。なければ表示文字から金額を除いたもの */
export function parseTitle(item: RawMercariItem): string {
  const fromAlt = item.alt?.replace(/のサムネイル(\s*売り切れ)?$/, "").trim();
  if (fromAlt) return fromAlt;
  return item.text.replace(/[¥￥]\s*[\d,]+/, "").replace(/\s+/g, " ").trim();
}

/**
 * 生の値 → 保存する形。販売中はメルカリの個人出品（/item/m…）だけを扱う。
 * allowShops = true（売り切れの記録用）のときはメルカリショップの商品（/shops/product/…）も扱う（実際に売れた価格なので）
 */
export function normalizeMercariItem(
  item: RawMercariItem,
  usdJpy: number | null = null,
  usdMarkupPct = 0,
  allowShops = false,
): (NormalizedListing & { converted: boolean }) | null {
  const personal = /^\/item\/(m\d+)/.exec(item.href);
  const shop = allowShops ? /^\/shops\/product\/([A-Za-z0-9]+)/.exec(item.href) : null;
  if (!personal && !shop) return null; // ショップ出品などは対象外
  const externalId = personal ? personal[1] : `shop-${shop![1]}`;
  const url = personal ? `https://jp.mercari.com/item/${personal[1]}` : `https://jp.mercari.com/shops/product/${shop![1]}`;
  if (/^\s*(現在|Current)/i.test(item.text)) return null; // オークション（入札中の価格）は即購入できないので対象外
  const parsed = parseMercariPrice(item.text, usdJpy, usdMarkupPct);
  const title = parseTitle(item);
  if (parsed === null || !title) return null;
  const price = parsed.jpy;
  return {
    converted: parsed.converted,
    external_id: externalId,
    url,
    title,
    image_url: item.img?.startsWith("https://") ? item.img : null,
    price,
    currency: "JPY",
    // 検索結果には送料が出ないため不明（多くは送料込み）。計算は設定 cost.mercari の目安を使う
    shipping_cost: null,
    shipping_currency: null,
    shipping_type: null,
    import_charges: null,
    import_charges_currency: null,
    seller: null,
    item_country: "JP",
  };
}

export type PageCheck = { httpStatus: number | null; title: string; bodyText: string; itemCount: number };

const BLOCK_WORDS = ["captcha", "access denied", "forbidden", "アクセスが集中", "不正なアクセス", "ロボットではありません", "too many requests"];

/**
 * ブロック（アクセス制限）を疑うかどうか。疑わしければ理由を返す（その実行は止める）。
 * 迂回はしない。止めて記録し、LINE で知らせるだけ。
 */
export function detectBlock(p: PageCheck): string | null {
  if (p.httpStatus !== null && [401, 403, 429, 503].includes(p.httpStatus)) return `HTTP ${p.httpStatus}`;
  const text = `${p.title}\n${p.bodyText}`.toLowerCase();
  const word = BLOCK_WORDS.find((w) => text.includes(w));
  if (word) return `ページに「${word}」`;
  if (p.itemCount === 0 && !p.bodyText.includes("の検索結果")) return "検索結果のページが表示されませんでした";
  return null;
}

/**
 * 今回の検索に出なかった「販売中」の出品が、なくなった（売り切れ・削除）とみなせるか。
 * 価格順に読んでいるので、読んだ範囲の中の価格なのに出てこなければ、もう販売中ではない。
 * 例: 高い順なら、読んだ範囲の最安値より高いのに出てこない → なくなった
 */
export function isGoneFromSearch(
  oldPrice: number,
  seen: { min: number; max: number } | null,
  order: string,
  reachedEnd: boolean,
): boolean {
  if (reachedEnd) return true;
  if (seen === null) return false;
  return order === "desc" ? oldPrice > seen.min : oldPrice < seen.max;
}

/** このカード番号を今回の実行で見るか（rotation_hours 時間で全カードを1周） */
export function inRotation(index: number, now: Date, rotationHours: number): boolean {
  const n = Math.max(1, Math.floor(rotationHours));
  const slot = Math.floor(now.getTime() / 3600e3) % n;
  return index % n === slot;
}

/** 同じ出品がページに2回出ることがある（読み込み中の並び替えなど）。最初の1件だけ残す */
export function uniqueByExternalId<T extends { external_id: string }>(list: T[]): T[] {
  const seen = new Set<string>();
  return list.filter((l) => (seen.has(l.external_id) ? false : (seen.add(l.external_id), true)));
}

/**
 * 売り切れで見つけた出品の「売れた日時」を決める。
 * - 前から知っている販売中の出品 → 今（なくなったと判定済みならその時刻）
 * - 初めて見る出品で、このカード番号の売り切れ検索が初回 → 日付不明（null。相場に使わない）
 * - 初めて見る出品で、2回目以降 → 今（前回から今回の間に売れた）
 */
export function soldAt(
  old: { status: string; status_changed_at: string | null } | undefined,
  firstScan: boolean,
  now: string,
): string | null {
  if (old) return old.status === "removed" && old.status_changed_at ? old.status_changed_at : now;
  return firstScan ? null : now;
}
