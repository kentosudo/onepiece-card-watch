import { createClient } from "@/lib/supabase/server";
import { activeOrRecentSoldFilter } from "./filters";

export type Listing = {
  id: string;
  card_id: string;
  site: "ebay" | "mercari" | "snkrdunk";
  external_id: string;
  url: string;
  title: string;
  image_url: string | null;
  price: number;
  currency: string;
  shipping_cost: number | null;
  shipping_currency: string | null;
  import_charges: number | null;
  import_charges_currency: string | null;
  status: "active" | "sold" | "removed";
  is_excluded: boolean;
  first_seen_at: string;
  last_seen_at: string;
  status_changed_at: string | null;
};

export type FetchRun = {
  id: number;
  site: string;
  started_at: string;
  finished_at: string | null;
  status: "running" | "success" | "partial" | "error" | "blocked";
  listings_found: number;
  new_listings: number;
  api_calls: number;
  message: string | null;
};

/** カード1枚の出品（販売中を安い順、そのあと終了したものを新しい順） */
export async function listListingsForCard(cardId: string): Promise<Listing[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("listings")
    .select(
      "id, card_id, site, external_id, url, title, image_url, price, currency, shipping_cost, shipping_currency, import_charges, import_charges_currency, status, is_excluded, first_seen_at, last_seen_at, status_changed_at",
    )
    .eq("card_id", cardId)
    .order("price", { ascending: true })
    .limit(200);
  if (error) throw new Error("出品を読み込めませんでした");
  return (data ?? []) as Listing[];
}

/** サイトごとの最新の取得記録 */
export async function latestFetchRuns(): Promise<FetchRun[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("fetch_runs")
    .select("id, site, started_at, finished_at, status, listings_found, new_listings, api_calls, message")
    .order("started_at", { ascending: false })
    .limit(30);
  if (error) return [];
  const seen = new Set<string>();
  return ((data ?? []) as FetchRun[]).filter((r) => (seen.has(r.site) ? false : (seen.add(r.site), true)));
}

/** 全カードの販売中の出品と、最近売れた出品（最安値・お得判定・売れた価格の相場に使う） */
export async function listActiveListings(): Promise<Listing[]> {
  const supabase = await createClient();
  const out: Listing[] = [];
  for (let page = 0; page < 20; page++) {
    const { data, error } = await supabase
      .from("listings")
      .select(
        "id, card_id, site, external_id, url, title, image_url, price, currency, shipping_cost, shipping_currency, import_charges, import_charges_currency, status, is_excluded, first_seen_at, last_seen_at, status_changed_at",
      )
      .or(activeOrRecentSoldFilter())
      .order("id")
      .range(page * 1000, page * 1000 + 999);
    if (error) throw new Error("出品を読み込めませんでした");
    out.push(...((data ?? []) as Listing[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}
