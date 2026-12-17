"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { fieldErrors } from "@/lib/cards/schema";
import { holdingInputSchema } from "@/lib/portfolio/schema";

export type HoldingFormState = { errors: Record<string, string>; message: string | null };

function readForm(formData: FormData) {
  const text = (k: string) => String(formData.get(k) ?? "");
  const site = (k: string) => (text(k) === "" ? null : text(k));
  return {
    card_id: text("card_id"),
    quantity: text("quantity") || "1",
    purchase_price_jpy: text("purchase_price_jpy"),
    purchase_date: text("purchase_date"),
    purchase_site: site("purchase_site"),
    cert_number: text("cert_number"),
    memo: text("memo"),
    status: formData.get("status") === "sold" ? "sold" : "holding",
    sold_price_jpy: text("sold_price_jpy"),
    sold_fees_jpy: text("sold_fees_jpy"),
    sold_date: text("sold_date"),
    sold_site: site("sold_site"),
  };
}

const SAVE_ERROR = "保存できませんでした。時間をおいてもう一度お試しください";

function done(cardId: string) {
  revalidatePath("/portfolio");
  revalidatePath(`/cards/${cardId}`);
  redirect("/portfolio");
}

export async function createHolding(_prev: HoldingFormState, formData: FormData): Promise<HoldingFormState> {
  const parsed = holdingInputSchema.safeParse(readForm(formData));
  if (!parsed.success) return { errors: fieldErrors(parsed.error), message: null };
  const supabase = await createClient();
  const { error } = await supabase.from("holdings").insert(parsed.data);
  if (error) return { errors: {}, message: SAVE_ERROR };
  done(parsed.data.card_id);
  return { errors: {}, message: null };
}

export async function updateHolding(id: string, _prev: HoldingFormState, formData: FormData): Promise<HoldingFormState> {
  const parsed = holdingInputSchema.safeParse(readForm(formData));
  if (!parsed.success) return { errors: fieldErrors(parsed.error), message: null };
  const supabase = await createClient();
  const { error } = await supabase.from("holdings").update(parsed.data).eq("id", id);
  if (error) return { errors: {}, message: SAVE_ERROR };
  done(parsed.data.card_id);
  return { errors: {}, message: null };
}

export async function deleteHolding(id: string, cardId: string) {
  const supabase = await createClient();
  await supabase.from("holdings").delete().eq("id", id);
  done(cardId);
}
