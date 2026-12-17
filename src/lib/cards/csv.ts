import Papa from "papaparse";
import { cardInputSchema, fieldErrors, splitKeywords, type CardInput } from "./schema";

/**
 * CSV の列名。日本語の見出しでも英語の見出しでも読めるようにする。
 * 1行目は見出し行にすること。
 */
const HEADER_ALIASES: Record<string, keyof CsvRow> = {
  card_number: "card_number",
  カード番号: "card_number",
  番号: "card_number",
  name: "name",
  カード名: "name",
  名前: "name",
  set_name: "set_name",
  収録弾: "set_name",
  弾: "set_name",
  variant: "variant",
  バージョン: "variant",
  image_url: "image_url",
  画像url: "image_url",
  画像: "image_url",
  search_keywords: "search_keywords",
  検索キーワード: "search_keywords",
  exclude_keywords: "exclude_keywords",
  除外キーワード: "exclude_keywords",
  memo: "memo",
  メモ: "memo",
  needs_review: "needs_review",
  要確認: "needs_review",
};

type CsvRow = {
  card_number?: string;
  name?: string;
  set_name?: string;
  variant?: string;
  image_url?: string;
  search_keywords?: string;
  exclude_keywords?: string;
  memo?: string;
  needs_review?: string;
};

export type CsvRowResult =
  | { line: number; ok: true; card: CardInput }
  | { line: number; ok: false; raw: CsvRow; errors: Record<string, string> };

export type CsvParseResult = {
  rows: CsvRowResult[];
  /** ファイル全体の問題（見出しが足りない等） */
  fileErrors: string[];
};

function toBool(v: string | undefined): boolean {
  if (!v) return false;
  return ["1", "true", "yes", "y", "はい", "○", "◯", "要確認", "要"].includes(v.trim().toLowerCase());
}

export const CSV_TEMPLATE =
  "カード番号,カード名,収録弾,バージョン,画像URL,検索キーワード,除外キーワード,メモ,要確認\n" +
  "OP05-119,モンキー・D・ルフィ,新時代の主役 [OP-05],コミックパラレル,,,,,はい\n";

/** CSV テキストを読み、行ごとに「登録できる / できない（理由）」を返す */
export function parseCardsCsv(text: string): CsvParseResult {
  const cleaned = text.replace(/^﻿/, ""); // Excel が付ける BOM を外す
  const parsed = Papa.parse<Record<string, string>>(cleaned, {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (h) => {
      const key = h.trim().toLowerCase().replace(/\s+/g, "_");
      return HEADER_ALIASES[key] ?? HEADER_ALIASES[h.trim()] ?? key;
    },
  });

  const fileErrors: string[] = [];
  const fields = parsed.meta.fields ?? [];
  if (!fields.includes("card_number")) fileErrors.push("「カード番号」の列が見つかりません");
  if (!fields.includes("name")) fileErrors.push("「カード名」の列が見つかりません");
  if (fileErrors.length > 0) return { rows: [], fileErrors };

  const seen = new Map<string, number>();
  const rows: CsvRowResult[] = parsed.data.map((raw, i) => {
    const line = i + 2; // 1行目は見出し
    const r = raw as CsvRow;
    const result = cardInputSchema.safeParse({
      card_number: r.card_number ?? "",
      name: r.name ?? "",
      set_name: r.set_name ?? "",
      variant: r.variant ?? "",
      image_url: r.image_url ?? "",
      search_keywords: splitKeywords(r.search_keywords),
      exclude_keywords: splitKeywords(r.exclude_keywords),
      memo: r.memo ?? "",
      needs_review: toBool(r.needs_review),
    });
    if (!result.success) {
      return { line, ok: false, raw: r, errors: fieldErrors(result.error) };
    }
    const key = `${result.data.card_number}|${result.data.variant}`;
    const dupLine = seen.get(key);
    if (dupLine) {
      return {
        line,
        ok: false,
        raw: r,
        errors: { card_number: `${dupLine}行目と同じカード番号・バージョンです` },
      };
    }
    seen.set(key, line);
    return { line, ok: true, card: result.data };
  });

  return { rows, fileErrors };
}
