/**
 * スニダンの販売履歴（スクショ or 貼り付けた文字）を読み取り、「売れた」出品として保存する。
 * 保存先は listings（site = snkrdunk, status = sold）。相場（売れた価格の最安値）の計算にそのまま使われる。
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { hasCardNumber, matchTitle, type MatchCard, type MatchRules } from "../matching/title";
import { loadSettingsMap } from "../notify/run";
import { toJstDate } from "../pricing/market";
import { cleanSales, extractSales, saleExternalIds, type Extracted, type Sale, type SalesSettings } from "./extract";

type CardRow = MatchCard & { name: string };

export type RecordResult = { ok: boolean; message: string; cardId?: string; created?: number };

/** 名前を比べやすくする（全角半角・空白・中黒・かっこの違いをなくし、末尾の [番号] と省略の「…」を除く） */
export function normalizeCardName(name: string): string {
  return name
    .normalize("NFKC")
    .replace(/(\.{2,}|…)+\s*$/, "")
    .replace(/\[[^\]]*\]?\s*$/, "")
    .replace(/\[[^\]]*\]\s*$/, "")
    .replace(/[\s・･·()（）]/g, "")
    .toLowerCase();
}

/** 途中までしか読めなかった番号（例 OP06-）の頭の部分。番号として使えなければ空 */
function numberPrefix(raw: string | null | undefined): string {
  const m = /^([A-Z]+\d*)(-\d{0,2})?/.exec((raw ?? "").normalize("NFKC").toUpperCase().replace(/\s/g, ""));
  return m ? m[0] : "";
}

/**
 * 商品名でカードを探す。スニダンのアプリは長い名前を「…」で省略するので、
 * まず「カード名が読み取った名前で始まる」カード、なければ「読み取った名前がカード名で始まる」カードを候補にする。
 */
export function findCardsByName<T extends { name: string; card_number: string; variant: string }>(cards: T[], itemName: string, rawNumber?: string | null): T[] {
  const want = normalizeCardName(itemName);
  if (want.length < 2) return [];
  let hits = cards.filter((c) => normalizeCardName(c.name).startsWith(want));
  if (hits.length === 0) {
    hits = cards.filter((c) => {
      const n = normalizeCardName(c.name);
      return n.length >= 2 && want.startsWith(n);
    });
    // 名前が短いカード（例「サボ」）は別バージョンにも当たるので、コミパラと書かれていればコミパラに絞る
    if (/コミパ|コミック/.test(want)) hits = hits.filter((c) => /コミック|コミパ/.test(c.variant));
  }
  const prefix = numberPrefix(rawNumber);
  if (hits.length > 1 && prefix) {
    const narrowed = hits.filter((c) => c.card_number.startsWith(prefix));
    if (narrowed.length > 0) hits = narrowed;
  }
  return hits;
}

/** 読み取った商品名・番号から、監視カードのどれかを決める */
export function findCardForSales(cards: CardRow[], ex: Pick<Extracted, "card_number" | "item_name">, rules: MatchRules, conditionKeyword: string) {
  const label = [ex.item_name, ex.card_number].filter(Boolean).join(" ");
  if (!label) return { card: null, reason: "画面からカード番号も商品名も読み取れませんでした" } as const;
  const candidates = cards.filter((c) => hasCardNumber(label, c.card_number));
  if (candidates.length === 0) {
    // 販売履歴の画面には番号が出ないことがあるので、スニダンの正式名称（カード名）で探す
    const byName = ex.item_name ? findCardsByName(cards, ex.item_name, ex.card_number) : [];
    if (byName.length === 1) return { card: byName[0], reason: null } as const;
    if (byName.length > 1) {
      return { card: null, reason: `名前の合うカードが${byName.length}枚あり（${byName.map((c) => c.card_number).join("・")}）、番号がないとどれか決められませんでした` } as const;
    }
    const full = ex.card_number && /^[A-Z]+\d*-\d{3}$/.test(ex.card_number.normalize("NFKC").toUpperCase().trim());
    return {
      card: null,
      reason: full ? `カード番号（${ex.card_number}）が監視リストにありません` : "カード番号が読み取れず、商品名でも監視リストのカードが見つかりませんでした",
    } as const;
  }
  const num = candidates[0].card_number;
  const same = candidates.filter((c) => c.card_number === num);
  if (same.length === 1) return { card: same[0], reason: null } as const;
  const r = matchTitle(`${label} ${conditionKeyword}`, same, rules);
  if (!r.matched) return { card: null, reason: `同じ番号のカードが複数あり、どれか決められませんでした（${r.reason}）` } as const;
  return { card: same.find((c) => c.id === r.cardId)!, reason: null } as const;
}

/** 販売履歴を保存する。すでに保存済みの取引は数えない */
export async function saveSales(
  db: SupabaseClient,
  owner: { userId: string; gameId: string },
  card: { id: string; name: string },
  sales: Sale[],
): Promise<{ created: number; duplicates: number }> {
  const ids = saleExternalIds(sales);
  const { data: existing, error } = await db
    .from("listings")
    .select("external_id, url")
    .eq("user_id", owner.userId)
    .eq("card_id", card.id)
    .eq("site", "snkrdunk");
  if (error) throw new Error(`出品を読めませんでした: ${error.message}`);
  const have = new Set((existing ?? []).map((r) => r.external_id as string));
  // スニダンの商品ページ（お知らせメールの URL から分かれば）。なければトップ
  const productUrl =
    (existing ?? []).map((r) => /^(https:\/\/snkrdunk\.com\/apparels\/\d+)/.exec(String(r.url))?.[1]).find(Boolean) ?? "https://snkrdunk.com/";
  const now = new Date().toISOString();
  let created = 0;
  let duplicates = 0;
  for (const [i, s] of sales.entries()) {
    if (have.has(ids[i])) {
      duplicates++;
      continue;
    }
    const { error: e } = await db.from("listings").insert({
      user_id: owner.userId,
      game_id: owner.gameId,
      card_id: card.id,
      site: "snkrdunk",
      external_id: ids[i],
      url: productUrl,
      title: `${card.name}（スニダンの販売履歴 ${s.date}）`,
      price: s.priceJpy,
      currency: "JPY",
      item_country: "JP",
      status: "sold",
      status_changed_at: `${s.date}T03:00:00Z`, // 日本時間の正午（時刻は分からないため）
      first_seen_at: now,
      last_seen_at: now,
    });
    if (e?.code === "23505") {
      duplicates++;
      continue;
    }
    if (e) throw new Error(`販売履歴を保存できませんでした: ${e.message}`);
    created++;
  }
  return { created, duplicates };
}

/** スクショ（image）または文字（text）から販売履歴を記録する。cardId を指定すればそのカードとして記録する */
export async function recordSales(
  db: SupabaseClient,
  owner: { userId: string; gameId: string },
  input: { image?: { mimeType: string; base64: string }; text?: string; cardId?: string },
): Promise<RecordResult> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return { ok: false, message: "画像を読むためのキー（GEMINI_API_KEY）が設定されていません" };
  const settingsMap = await loadSettingsMap(db, owner.userId, owner.gameId);
  const settings = settingsMap.get("snkrdunk.sales") as SalesSettings | undefined;
  if (!settings) return { ok: false, message: "設定「snkrdunk.sales」がありません" };
  if (!settings.enabled) return { ok: false, message: "販売履歴の読み取りは設定でオフになっています" };

  const today = toJstDate(new Date());
  const extracted = await extractSales({ apiKey, settings, today, image: input.image, text: input.text });
  const sales = cleanSales(extracted, settings.condition_keyword, today);
  // 本番の記録（Vercel のログ）に、読み取った中身を残す（原因調べ用）
  console.log("販売履歴の読み取り結果", JSON.stringify({ card_number: extracted.card_number, item_name: extracted.item_name, sales: extracted.sales.length, kept: sales.length }));
  const readLabel = `読み取った商品: ${extracted.item_name || "（読めず）"}／番号: ${extracted.card_number || "（読めず）"}`;

  const { data: cards, error } = await db
    .from("cards")
    .select("id, name, card_number, variant, grading_company, grade, search_keywords, exclude_keywords")
    .eq("user_id", owner.userId)
    .eq("game_id", owner.gameId);
  if (error) throw new Error(`カードを読めませんでした: ${error.message}`);

  let card: CardRow | null = null;
  if (input.cardId) {
    card = (cards as CardRow[]).find((c) => c.id === input.cardId) ?? null;
    if (!card) return { ok: false, message: "カードが見つかりません" };
    if (extracted.card_number && !hasCardNumber(`${extracted.item_name ?? ""} ${extracted.card_number}`, card.card_number)) {
      return { ok: false, message: `貼り付けた販売履歴のカード番号（${extracted.card_number}）が、このカード（${card.card_number}）と違います` };
    }
  } else {
    const rules: MatchRules = {
      globalExcludeKeywords: settingsMap.get("match.exclude_keywords") as string[],
      variantAliases: settingsMap.get("match.variant_aliases") as Record<string, string[]>,
      variantPriority: settingsMap.get("match.variant_priority") as string[],
    };
    const found = findCardForSales(cards as CardRow[], extracted, rules, settings.condition_keyword);
    if (!found.card) {
      return {
        ok: false,
        message: `${found.reason}。\n${readLabel}\n番号が写った画面（商品名の下に番号が出ている所まで）で、もう一度送ってみてください。`,
      };
    }
    card = found.card;
  }

  if (sales.length === 0) {
    return { ok: false, cardId: card.id, message: `${card.name}\n${settings.condition_keyword} の販売履歴（日付と金額）を読み取れませんでした。販売履歴の一覧が写った画面で、もう一度お試しください。` };
  }
  const { created, duplicates } = await saveSales(db, owner, card, sales);
  const lowest = Math.min(...sales.map((s) => s.priceJpy));
  const latest = [...sales].sort((a, b) => b.date.localeCompare(a.date))[0];
  const lines = [
    `${card.name}`,
    `販売履歴 ${sales.length}件を読み取りました（新しく記録 ${created}件${duplicates ? `・記録済み ${duplicates}件` : ""}）。`,
    `最安 ¥${lowest.toLocaleString("ja-JP")}／最新 ${latest.date} ¥${latest.priceJpy.toLocaleString("ja-JP")}`,
  ];
  return { ok: true, cardId: card.id, created, message: lines.join("\n") };
}
