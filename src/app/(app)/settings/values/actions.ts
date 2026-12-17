"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { costSettingsSchema } from "@/lib/pricing/settings";

export type SaveResult = { ok: boolean; message: string };

/** 設定値を1つ保存する。値は JSON の文字列で受け取る */
export async function saveSetting(key: string, valueJson: string, needsReview: boolean): Promise<SaveResult> {
  let value: unknown;
  try {
    value = JSON.parse(valueJson);
  } catch {
    return { ok: false, message: "値の形が正しくありません" };
  }

  // 費用・お得判定の設定は形をチェックする（数字の欄に文字が入っていないかなど）
  const shape = (costSettingsSchema.shape as Record<string, { safeParse: (v: unknown) => { success: boolean } }>)[key];
  if (shape && !shape.safeParse(value).success) {
    return { ok: false, message: "数字の欄に数字以外が入っているか、範囲外の値があります" };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("settings")
    .update({ value, needs_review: needsReview })
    .eq("key", key)
    .select("key");
  if (error || !data?.length) return { ok: false, message: "保存できませんでした。時間をおいてもう一度お試しください" };

  revalidatePath("/", "layout");
  return { ok: true, message: "保存しました" };
}
