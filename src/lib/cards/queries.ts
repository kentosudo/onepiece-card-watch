import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Card } from "./schema";

export async function listCards(): Promise<Card[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("cards")
    .select("*")
    .order("card_number", { ascending: true });
  if (error) throw new Error("カードを読み込めませんでした");
  return (data ?? []) as Card[];
}

export async function getCard(id: string): Promise<Card> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("cards").select("*").eq("id", id).maybeSingle();
  if (error || !data) notFound();
  return data as Card;
}
