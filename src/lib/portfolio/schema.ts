import { z } from "zod";

export const PURCHASE_SITES = ["ebay", "mercari", "snkrdunk", "other"] as const;
export const SELL_SITES = ["snkrdunk", "mercari", "ebay", "other"] as const;

const yen = (label: string) =>
  z
    .string()
    .trim()
    .transform((s) => s.replace(/[,，¥￥円\s]/g, "").replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)))
    .pipe(z.string().regex(/^\d+$/, `${label}は数字（円）で入力してください`))
    .transform(Number)
    .pipe(z.number().int().min(0).max(1_000_000_000, `${label}が大きすぎます`));

const optionalYen = (label: string) =>
  z
    .string()
    .trim()
    .transform((s) => (s === "" ? null : s))
    .nullable()
    .pipe(yen(label).nullable());

const optionalDate = z
  .string()
  .trim()
  .transform((s) => (s === "" ? null : s))
  .nullable()
  .pipe(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "日付の形が正しくありません").nullable());

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `${max}文字以内で入力してください`)
    .transform((s) => (s === "" ? null : s));

/** 画面の入力から作る「所有カード」の形 */
export const holdingInputSchema = z
  .object({
    card_id: z.string().uuid("カードを選んでください"),
    quantity: z.coerce.number().int("枚数は整数で入力してください").min(1, "枚数は1以上にしてください").max(999),
    purchase_price_jpy: yen("取得額"),
    purchase_date: optionalDate,
    purchase_site: z.enum(PURCHASE_SITES).nullable(),
    cert_number: optionalText(40),
    memo: optionalText(1000),
    status: z.enum(["holding", "sold"]),
    sold_price_jpy: optionalYen("売値"),
    sold_fees_jpy: optionalYen("手数料"),
    sold_date: optionalDate,
    sold_site: z.enum(SELL_SITES).nullable(),
  })
  .superRefine((v, ctx) => {
    if (v.status === "sold" && v.sold_price_jpy === null) {
      ctx.addIssue({ code: "custom", path: ["sold_price_jpy"], message: "売却済みにするときは売値を入力してください" });
    }
  })
  .transform((v) =>
    v.status === "holding" ? { ...v, sold_price_jpy: null, sold_fees_jpy: null, sold_date: null, sold_site: null } : v,
  );

export type HoldingInput = z.infer<typeof holdingInputSchema>;
