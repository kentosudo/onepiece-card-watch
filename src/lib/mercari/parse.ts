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
};

/** ページから取り出した生の値 */
export type RawMercariItem = { href: string; text: string; alt: string | null; img: string | null };

export function buildSearchUrl(cardNumber: string, s: MercariSearchSettings): string {
  const q = s.query_template.replace("{card_number}", cardNumber);
  const p = new URLSearchParams({ keyword: q, status: "on_sale", sort: s.sort, order: s.order });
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

/** サムネイルの代替テキスト「〇〇のサムネイル」→ タイトル。なければ表示文字から金額を除いたもの */
export function parseTitle(item: RawMercariItem): string {
  const fromAlt = item.alt?.replace(/のサムネイル$/, "").trim();
  if (fromAlt) return fromAlt;
  return item.text.replace(/[¥￥]\s*[\d,]+/, "").replace(/\s+/g, " ").trim();
}

/** 生の値 → 保存する形。メルカリの個人出品（/item/m…）だけを扱う */
export function normalizeMercariItem(item: RawMercariItem): NormalizedListing | null {
  const m = /^\/item\/(m\d+)/.exec(item.href);
  if (!m) return null; // ショップ出品などは対象外
  if (/^\s*現在/.test(item.text)) return null; // オークション（入札中の価格）は即購入できないので対象外
  const price = parseYen(item.text);
  const title = parseTitle(item);
  if (price === null || !title) return null;
  return {
    external_id: m[1],
    url: `https://jp.mercari.com/item/${m[1]}`,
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
