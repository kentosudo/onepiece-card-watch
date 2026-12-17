"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

/** 「これは別物」の切り替え。別物にした出品は相場の計算と通知から外す（フェーズ4・5） */
export async function setListingExcluded(listingId: string, cardId: string, excluded: boolean) {
  const supabase = await createClient();
  const { error } = await supabase
    .from("listings")
    .update({ is_excluded: excluded, excluded_reason: excluded ? "手動で別物に指定" : null })
    .eq("id", listingId);
  if (error) return { ok: false as const, message: "変更できませんでした。時間をおいてもう一度お試しください" };
  revalidatePath(`/cards/${cardId}`);
  return { ok: true as const };
}
