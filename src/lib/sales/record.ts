/**
 * スニダンの販売履歴（スクショ or 貼り付けた文字）を読み取り、「売れた」出品として保存する。
 * 保存先は listings（site = snkrdunk, status = sold）。相場（売れた価格の最安値）の計算にそのまま使われる。
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { hasCardNumber, matchTitle, type MatchCard, type MatchRules } from "../matching/title";
import { loadSettingsMap } from "../notify/run";
import { toJstDate } from "../pricing/market";
import { cleanSales, extractSales, pickCandidateByReference, saleExternalIds, type Extracted, type Sale, type SalesSettings } from "./extract";

type CardRow = MatchCard & { name: string };

export type RecordResult = {
  ok: boolean;
  message: string;
  cardId?: string;
  created?: number;
  /** どのカードか決められなかったとき、LINE のボタンで選んでもらう候補 */
  choices?: { pendingId: string; cardId: string; label: string }[];
};

type Img = { mimeType: string; base64: string };

/** 見本画像・選択待ちの画像を置く場所（Supabase Storage の非公開バケット） */
export const REF_BUCKET = "sales-refs";
const PENDING_KEY = "snkrdunk.sales_pending";

type Pending = { sales: Sale[]; candidates: string[]; image_path: string | null; created_at: string };

async function ensureBucket(db: SupabaseClient) {
  const { data } = await db.storage.getBucket(REF_BUCKET);
  if (!data) {
    const { error } = await db.storage.createBucket(REF_BUCKET, { public: false });
    if (error && !/already exists/i.test(error.message)) throw new Error(`画像の置き場所を作れませんでした: ${error.message}`);
  }
}

function extOf(mimeType: string) {
  return mimeType.includes("png") ? "png" : mimeType.includes("webp") ? "webp" : "jpg";
}

/** カードの見本画像（新しいものから最大 n 枚） */
async function loadReferences(db: SupabaseClient, cardId: string, n = 1): Promise<Img[]> {
  const { data } = await db.storage.from(REF_BUCKET).list(`refs/${cardId}`, { limit: 20, sortBy: { column: "created_at", order: "desc" } });
  const out: Img[] = [];
  for (const f of (data ?? []).slice(0, n)) {
    const { data: blob } = await db.storage.from(REF_BUCKET).download(`refs/${cardId}/${f.name}`);
    if (!blob) continue;
    out.push({ mimeType: blob.type || "image/jpeg", base64: Buffer.from(await blob.arrayBuffer()).toString("base64") });
  }
  return out;
}

async function loadPendingMap(db: SupabaseClient, owner: { userId: string; gameId: string }): Promise<Record<string, Pending>> {
  const { data } = await db.from("settings").select("value").eq("user_id", owner.userId).eq("game_id", owner.gameId).eq("key", PENDING_KEY).maybeSingle();
  return (data?.value as Record<string, Pending> | undefined) ?? {};
}

async function savePendingMap(db: SupabaseClient, owner: { userId: string; gameId: string }, map: Record<string, Pending>) {
  // 7日より古いものと、多すぎる分は消す
  const cutoff = Date.now() - 7 * 86400e3;
  const entries = Object.entries(map)
    .filter(([, p]) => Date.parse(p.created_at) >= cutoff)
    .sort((a, b) => b[1].created_at.localeCompare(a[1].created_at))
    .slice(0, 20);
  const { error } = await db.from("settings").upsert(
    {
      user_id: owner.userId,
      game_id: owner.gameId,
      key: PENDING_KEY,
      value: Object.fromEntries(entries),
      description: "LINE のボタンでカードを選んでもらう途中の販売履歴（自動で使う。手で変えない）",
      needs_review: false,
    },
    { onConflict: "user_id,game_id,key" },
  );
  if (error) throw new Error(`選択待ちの記録を保存できませんでした: ${error.message}`);
}

function choiceLabel(c: CardRow) {
  return `${c.card_number} ${c.variant}`.slice(0, 20);
}

function summaryLines(card: { name: string }, sales: Sale[], created: number, duplicates: number) {
  const lowest = Math.min(...sales.map((s) => s.priceJpy));
  const latest = [...sales].sort((a, b) => b.date.localeCompare(a.date))[0];
  return [
    `${card.name}`,
    `販売履歴 ${sales.length}件を読み取りました（新しく記録 ${created}件${duplicates ? `・記録済み ${duplicates}件` : ""}）。`,
    `最安 ¥${lowest.toLocaleString("ja-JP")}／最新 ${latest.date} ¥${latest.priceJpy.toLocaleString("ja-JP")}`,
  ].join("\n");
}

/** LINE のボタンで選ばれたカードに記録し、そのスクショをカードの見本として残す。cardId が "none" なら取り消し */
export async function confirmPendingSales(
  db: SupabaseClient,
  owner: { userId: string; gameId: string },
  pendingId: string,
  cardId: string,
): Promise<RecordResult> {
  const map = await loadPendingMap(db, owner);
  const p = map[pendingId];
  if (!p) return { ok: false, message: "この選択はもう使えません（記録済み・取り消し済み、または7日より前のもの）。必要なら画像をもう一度送ってください。" };
  delete map[pendingId];
  if (cardId === "none") {
    await savePendingMap(db, owner, map);
    if (p.image_path) await db.storage.from(REF_BUCKET).remove([p.image_path]);
    return { ok: true, message: "記録しませんでした。" };
  }
  if (!p.candidates.includes(cardId)) return { ok: false, message: "候補にないカードです" };
  const { data: card } = await db.from("cards").select("id, name").eq("id", cardId).eq("user_id", owner.userId).single();
  if (!card) return { ok: false, message: "カードが見つかりません" };
  const { created, duplicates } = await saveSales(db, owner, card, p.sales);
  if (p.image_path) {
    // 次から自動で見比べられるよう、このスクショをカードの見本にする
    const to = `refs/${cardId}/${p.image_path.split("/").pop()}`;
    const { error } = await db.storage.from(REF_BUCKET).move(p.image_path, to);
    if (error) console.error("見本画像を保存できませんでした", error.message);
  }
  await savePendingMap(db, owner, map);
  return { ok: true, cardId, created, message: `${summaryLines(card, p.sales, created, duplicates)}\n（このスクショを見本として保存しました。次からは自動で見分けます）` };
}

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
      return { card: null, candidates: byName, reason: `名前の合うカードが${byName.length}枚あり（${byName.map((c) => c.card_number).join("・")}）、番号がないとどれか決められませんでした` } as const;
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
  if (!r.matched) return { card: null, candidates: same, reason: `同じ番号のカードが複数あり、どれか決められませんでした（${r.reason}）` } as const;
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
    if (!found.card && found.candidates && input.image && sales.length > 0) {
      // 名前の合うカードが複数: 見本画像があれば AI に見比べさせる。決まらなければボタンで選んでもらう
      const candidates = found.candidates as CardRow[];
      const references: { id: string; label: string; image: Img }[] = [];
      for (const c of candidates) for (const img of await loadReferences(db, c.id)) references.push({ id: c.id, label: choiceLabel(c), image: img });
      const picked = await pickCandidateByReference({ apiKey, settings, screenshot: input.image, references }).catch((e) => {
        console.error("見本との見比べに失敗", e);
        return null;
      });
      console.log("見本との見比べ", JSON.stringify({ candidates: candidates.length, references: references.length, picked }));
      if (picked) {
        const card = candidates.find((c) => c.id === picked)!;
        const { created, duplicates } = await saveSales(db, owner, card, sales);
        return { ok: true, cardId: card.id, created, message: `${summaryLines(card, sales, created, duplicates)}\n（見本の画像と見比べてカードを決めました）` };
      }
      await ensureBucket(db);
      const pendingId = crypto.randomUUID().slice(0, 8);
      const path = `pending/${pendingId}.${extOf(input.image.mimeType)}`;
      const { error: upErr } = await db.storage.from(REF_BUCKET).upload(path, Buffer.from(input.image.base64, "base64"), { contentType: input.image.mimeType });
      if (upErr) console.error("選択待ちの画像を保存できませんでした", upErr.message);
      const map = await loadPendingMap(db, owner);
      map[pendingId] = { sales, candidates: candidates.map((c) => c.id), image_path: upErr ? null : path, created_at: new Date().toISOString() };
      await savePendingMap(db, owner, map);
      return {
        ok: false,
        message: `${extracted.item_name ?? "このカード"}\n名前の合うカードが${candidates.length}枚あります。下のボタンから、どのカードか選んでください（販売履歴 ${sales.length}件はまだ記録していません）。`,
        choices: candidates.slice(0, 12).map((c) => ({ pendingId, cardId: c.id, label: choiceLabel(c) })),
      };
    }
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
  return { ok: true, cardId: card.id, created, message: summaryLines(card, sales, created, duplicates) };
}
