"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { cardInputSchema, fieldErrors, splitKeywords } from "@/lib/cards/schema";
import { parseCardsCsv } from "@/lib/cards/csv";

export type CardFormState = {
  errors: Record<string, string>;
  message: string | null;
};

function readCardForm(formData: FormData) {
  const threshold = String(formData.get("alert_threshold_pct") ?? "").trim();
  return {
    card_number: String(formData.get("card_number") ?? ""),
    name: String(formData.get("name") ?? ""),
    set_name: String(formData.get("set_name") ?? ""),
    variant: String(formData.get("variant") ?? ""),
    image_url: String(formData.get("image_url") ?? ""),
    search_keywords: splitKeywords(String(formData.get("search_keywords") ?? "")),
    exclude_keywords: splitKeywords(String(formData.get("exclude_keywords") ?? "")),
    memo: String(formData.get("memo") ?? ""),
    alert_threshold_pct: threshold === "" ? null : Number(threshold),
    needs_review: formData.get("needs_review") === "on",
    // 編集画面では hidden の "off" とチェックボックスの "on" が送られる。新規登録では送られない（＝監視する）
    is_active: formData.has("is_active") ? formData.getAll("is_active").includes("on") : true,
  };
}

const DUPLICATE_MESSAGE = "同じカード番号・バージョンのカードがすでに登録されています";

export async function createCard(_prev: CardFormState, formData: FormData): Promise<CardFormState> {
  const parsed = cardInputSchema.safeParse(readCardForm(formData));
  if (!parsed.success) return { errors: fieldErrors(parsed.error), message: null };

  const supabase = await createClient();
  const { data, error } = await supabase.from("cards").insert(parsed.data).select("id").single();
  if (error) {
    if (error.code === "23505") return { errors: { card_number: DUPLICATE_MESSAGE }, message: null };
    return { errors: {}, message: "保存できませんでした。時間をおいてもう一度お試しください" };
  }

  revalidatePath("/watchlist");
  redirect(`/cards/${data.id}`);
}

export async function updateCard(
  id: string,
  _prev: CardFormState,
  formData: FormData,
): Promise<CardFormState> {
  const parsed = cardInputSchema.safeParse(readCardForm(formData));
  if (!parsed.success) return { errors: fieldErrors(parsed.error), message: null };

  const supabase = await createClient();
  const { error } = await supabase.from("cards").update(parsed.data).eq("id", id);
  if (error) {
    if (error.code === "23505") return { errors: { card_number: DUPLICATE_MESSAGE }, message: null };
    return { errors: {}, message: "保存できませんでした。時間をおいてもう一度お試しください" };
  }

  revalidatePath("/watchlist");
  revalidatePath(`/cards/${id}`);
  redirect(`/cards/${id}`);
}

export async function deleteCard(id: string): Promise<string | null> {
  const supabase = await createClient();
  const { error } = await supabase.from("cards").delete().eq("id", id);
  if (error) {
    // 23503 = ポートフォリオに所有記録があるカード（記録を守るため消せない）
    return error.code === "23503"
      ? "ポートフォリオに所有記録があるため削除できません。監視だけ止めたいときは、編集で「このカードを監視する」を外してください。"
      : "削除できませんでした。時間をおいてもう一度お試しください";
  }
  revalidatePath("/watchlist");
  redirect("/watchlist");
}

export async function setCardActive(id: string, isActive: boolean) {
  const supabase = await createClient();
  await supabase.from("cards").update({ is_active: isActive }).eq("id", id);
  revalidatePath("/watchlist");
  revalidatePath(`/cards/${id}`);
}

export type ImportResult = {
  ok: boolean;
  inserted: number;
  updated: number;
  skipped: number;
  message: string;
};

/**
 * CSV を取り込む。同じカード番号・バージョンがすでにあれば上書き（メモ等も CSV の内容で更新）、なければ追加。
 * 間違いのある行は飛ばす。
 */
export async function importCardsCsv(csvText: string): Promise<ImportResult> {
  const { rows, fileErrors } = parseCardsCsv(csvText);
  if (fileErrors.length > 0) {
    return { ok: false, inserted: 0, updated: 0, skipped: 0, message: fileErrors.join(" / ") };
  }
  const valid = rows.filter((r) => r.ok).map((r) => (r.ok ? r.card : null)).filter((c) => c !== null);
  const skipped = rows.length - valid.length;
  if (valid.length === 0) {
    return { ok: false, inserted: 0, updated: 0, skipped, message: "登録できる行がありませんでした" };
  }

  const supabase = await createClient();
  const { data: existing } = await supabase
    .from("cards")
    .select("card_number, variant")
    .in(
      "card_number",
      valid.map((c) => c.card_number),
    );
  const keyOf = (c: { card_number: string; variant: string }) => `${c.card_number}|${c.variant}`;
  const existingSet = new Set((existing ?? []).map((e) => keyOf(e as { card_number: string; variant: string })));

  const { error } = await supabase.from("cards").upsert(valid, {
    onConflict: "user_id,game_id,card_number,variant,language,grading_company,grade",
  });
  if (error) {
    return { ok: false, inserted: 0, updated: 0, skipped, message: "保存できませんでした。時間をおいてもう一度お試しください" };
  }

  const updated = valid.filter((c) => existingSet.has(keyOf(c))).length;
  revalidatePath("/watchlist");
  return {
    ok: true,
    inserted: valid.length - updated,
    updated,
    skipped,
    message: "取り込みが完了しました",
  };
}

export type SalesPasteState = { ok: boolean | null; message: string | null };

/** カード詳細の「販売履歴を貼り付け」: スニダンの販売履歴の文字を読み取り、売れた価格として記録する */
export async function recordSalesFromText(cardId: string, _prev: SalesPasteState, formData: FormData): Promise<SalesPasteState> {
  const text = String(formData.get("sales_text") ?? "").trim();
  if (text.length < 10) return { ok: false, message: "販売履歴の文字を貼り付けてください" };
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return { ok: false, message: "ログインし直してください" };
  const { data: card } = await supabase.from("cards").select("game_id").eq("id", cardId).single();
  if (!card) return { ok: false, message: "カードが見つかりません" };
  try {
    // 出品の表は画面からは書き込めない設定（RLS）なので、ログインとカードの持ち主を確かめたうえで管理用の接続で保存する
    const { recordSales } = await import("@/lib/sales/record");
    const { createAdminClient } = await import("@/lib/supabase/admin");
    const r = await recordSales(createAdminClient(), { userId, gameId: card.game_id }, { text, cardId });
    if (r.ok) revalidatePath(`/cards/${cardId}`);
    return { ok: r.ok, message: r.message };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "記録に失敗しました" };
  }
}
