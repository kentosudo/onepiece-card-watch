import { z } from "zod";

// カード番号の形式（例: OP05-119, EB01-061, ST10-013, PRB01-001, P-001）
export const CARD_NUMBER_PATTERN = /^[A-Z]{1,4}\d{0,3}-\d{3}$/;

/** 「、」「,」改行などで区切られたキーワードを配列にする（空と重複は除く） */
export function splitKeywords(input: string | null | undefined): string[] {
  if (!input) return [];
  const parts = input
    .split(/[,、，\n|｜]/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  return Array.from(new Set(parts));
}

/** 全角英数字・全角ハイフンを半角にし、大文字にそろえる（例: ｏｐ０５ー１１９ → OP05-119） */
export function normalizeCardNumber(input: string): string {
  return input
    .trim()
    .replace(/[Ａ-Ｚａ-ｚ０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[ー－―‐−]/g, "-")
    .replace(/\s+/g, "")
    .toUpperCase();
}

export const DEFAULT_VARIANT = "コミックパラレル";

const optionalText = z
  .string()
  .trim()
  .transform((s) => (s === "" ? null : s))
  .nullable()
  .optional();

/** 画面の入力・CSVの1行から作る「カード」の形 */
export const cardInputSchema = z.object({
  card_number: z
    .string()
    .transform(normalizeCardNumber)
    .pipe(z.string().regex(CARD_NUMBER_PATTERN, "カード番号は「OP05-119」のような形で入力してください")),
  name: z.string().trim().min(1, "カード名を入力してください").max(100, "カード名が長すぎます"),
  set_name: optionalText,
  // 対象のバージョン（空ならコミックパラレル）
  variant: z
    .string()
    .trim()
    .max(50, "バージョン名が長すぎます")
    .optional()
    .transform((s) => (s ? s : DEFAULT_VARIANT)),
  image_url: optionalText.pipe(
    z
      .string()
      .url("画像URLは https:// から始まる形で入力してください")
      .refine((u) => u.startsWith("https://") || u.startsWith("http://"), "画像URLは https:// から始まる形で入力してください")
      .nullable()
      .optional(),
  ),
  search_keywords: z.array(z.string()).default([]),
  exclude_keywords: z.array(z.string()).default([]),
  memo: optionalText,
  alert_threshold_pct: z
    .number()
    .gt(0, "閾値は0より大きくしてください")
    .lt(100, "閾値は100未満にしてください")
    .nullable()
    .optional(),
  needs_review: z.boolean().default(false),
  is_active: z.boolean().default(true),
});

export type CardInput = z.infer<typeof cardInputSchema>;

/** DB の cards テーブルの1行 */
export type Card = {
  id: string;
  user_id: string;
  game_id: string;
  card_number: string;
  name: string;
  set_name: string | null;
  variant: string;
  language: string;
  grading_company: string;
  grade: string;
  image_url: string | null;
  search_keywords: string[];
  exclude_keywords: string[];
  memo: string | null;
  alert_threshold_pct: number | null;
  is_active: boolean;
  needs_review: boolean;
  created_at: string;
  updated_at: string;
};

/** zod のエラーを「項目名 → メッセージ」にまとめる */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "_");
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}
