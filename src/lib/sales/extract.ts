/**
 * スニダンの販売履歴（Kento さんが自分で開いた画面のスクショ、またはコピーした文字）から、
 * 売れた日付と金額を Google の Gemini API で読み取る。スニダンのサイトにはアクセスしない。
 * モデル名・対象の状態（PSA10）は設定 snkrdunk.sales から読む。
 */
import { z } from "zod";

export type SalesSettings = {
  enabled: boolean;
  model: string;
  /** 混み合って断られたときに使う予備のモデル */
  fallback_models?: string[];
  condition_keyword: string;
};

/** 混み合い・回数制限（やり直せば通ることがある） */
export function isRetryableStatus(status: number): boolean {
  return status === 429 || status === 500 || status === 503 || status === 504;
}

export const extractedSchema = z.object({
  card_number: z.string().nullable().optional(),
  item_name: z.string().nullable().optional(),
  sales: z.array(
    z.object({
      date: z.string().nullable().optional(),
      price_jpy: z.number(),
      condition: z.string().nullable().optional(),
    }),
  ),
});
export type Extracted = z.infer<typeof extractedSchema>;

export type Sale = { date: string; priceJpy: number };

const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    card_number: { type: "STRING", nullable: true, description: "カード番号（例 OP01-016）" },
    item_name: { type: "STRING", nullable: true, description: "商品名" },
    sales: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          date: { type: "STRING", nullable: true, description: "売れた日 YYYY-MM-DD" },
          price_jpy: { type: "INTEGER", description: "売れた金額（円）" },
          condition: { type: "STRING", nullable: true, description: "状態（例 PSA10）" },
        },
        required: ["price_jpy"],
      },
    },
  },
  required: ["sales"],
};

export function buildPrompt(today: string, conditionKeyword: string): string {
  return [
    `今日の日付は ${today}（日本時間）です。`,
    "これはトレーディングカードの売買サイト「スニダン」の、ある商品の販売履歴（実際に売れた取引の一覧）です。",
    "商品のカード番号（例 OP01-016。商品名の末尾の [ ] の中や、カード画像の右下などに書かれていることが多い）と商品名（画面に表示されているとおり）、そして販売履歴の各取引の「売れた日」「金額（円）」「状態」を取り出してください。",
    `状態が「${conditionKeyword}」の取引だけを含めてください。それ以外の状態の取引や、出品中（まだ売れていない）の価格は含めないでください。`,
    "商品名が「…」で省略されているときは、見えている部分をそのまま書いてください。カード番号が途中までしか見えないときは、見えている部分だけを書いてください。",
    "「1日前」「3時間前」のような書き方は、今日の日付から計算して YYYY-MM-DD にしてください。日付が読めない取引は date を null にしてください。",
    "金額はカンマや円記号を除いた整数にしてください。販売履歴が見当たらなければ sales を空の配列にしてください。",
  ].join("\n");
}

/** Gemini に画像または文字を送り、読み取った結果を返す */
export async function extractSales(opts: {
  apiKey: string;
  settings: SalesSettings;
  today: string;
  image?: { mimeType: string; base64: string };
  text?: string;
}): Promise<Extracted> {
  const parts: unknown[] = [{ text: buildPrompt(opts.today, opts.settings.condition_keyword) }];
  if (opts.image) parts.push({ inlineData: { mimeType: opts.image.mimeType, data: opts.image.base64 } });
  if (opts.text) parts.push({ text: `--- ここから販売履歴 ---\n${opts.text.slice(0, 20000)}` });
  const text = await callGemini(opts.apiKey, opts.settings, parts, RESPONSE_SCHEMA);
  const parsed = extractedSchema.safeParse(JSON.parse(text || "{}"));
  if (!parsed.success) throw new Error("読み取った結果の形が想定と違いました");
  return parsed.data;
}

/**
 * 読み取った取引を、保存してよいものだけに絞る。
 * 状態が対象（PSA10）でないもの・日付が読めない／未来／古すぎるもの・金額がおかしいものは除く。
 */
export function cleanSales(extracted: Extracted, conditionKeyword: string, today: string, maxAgeDays = 365): Sale[] {
  const oldest = new Date(Date.parse(`${today}T00:00:00Z`) - maxAgeDays * 86400e3).toISOString().slice(0, 10);
  const kw = conditionKeyword.replace(/\s/g, "").toUpperCase();
  const out: Sale[] = [];
  for (const s of extracted.sales) {
    if (!Number.isInteger(s.price_jpy) || s.price_jpy <= 0 || s.price_jpy > 100_000_000) continue;
    const cond = (s.condition ?? "").replace(/\s/g, "").toUpperCase();
    if (!cond.includes(kw)) continue;
    // 「PSA10」を探すとき「PSA100」のような別の数字に引っかからないようにする
    if (/\d$/.test(kw) && new RegExp(`${kw}\\d`).test(cond)) continue;
    if (!s.date || !/^\d{4}-\d{2}-\d{2}$/.test(s.date)) continue;
    if (s.date > today || s.date < oldest) continue;
    out.push({ date: s.date, priceJpy: s.price_jpy });
  }
  return out;
}

/**
 * 1件ごとの識別子。同じスクショを2回送っても重複しないよう、日付・金額・その組み合わせの何件目かで決める。
 */
export function saleExternalIds(sales: Sale[]): string[] {
  const seen = new Map<string, number>();
  return sales.map((s) => {
    const base = `${s.date}-${s.priceJpy}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return `sale-${base}-${n}`;
  });
}

/** Gemini に送り、決まった形（JSON）の答えの文字を返す。混み合っていたらやり直し、予備のモデルも使う */
export async function callGemini(apiKey: string, settings: SalesSettings, parts: unknown[], schema: unknown): Promise<string> {
  const body = JSON.stringify({
    contents: [{ parts }],
    generationConfig: { responseMimeType: "application/json", responseSchema: schema, temperature: 0 },
  });
  // 混み合っていたら、少し待ってやり直す → それでもだめなら予備のモデルで読む（合計で数十秒以内）
  const models = [settings.model, settings.model, ...(settings.fallback_models ?? [])];
  type GeminiResponse = {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
    error?: { message?: string };
  };
  let json: GeminiResponse | null = null;
  let lastError = "";
  for (const [i, model] of models.entries()) {
    if (i > 0) await new Promise((r) => setTimeout(r, i === 1 ? 2000 : 1000));
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
      body,
    });
    const j = (await res.json().catch(() => null)) as GeminiResponse | null;
    if (res.ok) {
      json = j;
      break;
    }
    lastError = `${res.status}: ${j?.error?.message?.slice(0, 120) ?? ""}`;
    if (!isRetryableStatus(res.status)) break;
  }
  if (!json) {
    throw new Error(
      lastError.startsWith("503") || lastError.startsWith("429")
        ? "AI（Google）が混み合っていて読み取れませんでした。数分おいて、同じ画像をもう一度送ってください"
        : `画像の読み取りに失敗しました（${lastError}）`,
    );
  }
  return json?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
}

const PICK_SCHEMA = {
  type: "OBJECT",
  properties: {
    candidate_id: { type: "STRING", nullable: true, description: "同じカードだと判断した候補のID。分からなければ null" },
    confident: { type: "BOOLEAN", description: "イラスト・構図がはっきり一致して確信があるか" },
  },
  required: ["confident"],
};

/**
 * スクショに写ったカードの絵と、候補ごとの見本画像（以前に Kento さんがボタンで選んだスクショ）を見比べて、どの候補かを選ぶ。
 * 確信がなければ null（そのときは LINE のボタンで選んでもらう）。
 */
export async function pickCandidateByReference(opts: {
  apiKey: string;
  settings: SalesSettings;
  screenshot: { mimeType: string; base64: string };
  references: { id: string; label: string; image: { mimeType: string; base64: string } }[];
}): Promise<string | null> {
  if (opts.references.length === 0) return null;
  const parts: unknown[] = [
    {
      text: [
        "1枚目の画像は、トレーディングカードの売買サイトの画面のスクショです。画面に写っているカードのイラストに注目してください。",
        "そのあとに、候補ごとの見本画像（同じサイトの画面のスクショ）が「候補ID」付きで続きます。",
        "1枚目に写っているカードと、イラスト・構図・キャラクターのポーズが同じカードの候補IDを1つ選んでください。",
        "商品名や価格ではなく、カードの絵で判断してください。どの見本とも一致しない、または確信が持てないときは candidate_id を null、confident を false にしてください。",
      ].join("\n"),
    },
    { inlineData: { mimeType: opts.screenshot.mimeType, data: opts.screenshot.base64 } },
  ];
  for (const r of opts.references) {
    parts.push({ text: `候補ID: ${r.id}（${r.label}）の見本` });
    parts.push({ inlineData: { mimeType: r.image.mimeType, data: r.image.base64 } });
  }
  const text = await callGemini(opts.apiKey, opts.settings, parts, PICK_SCHEMA);
  const ans = z.object({ candidate_id: z.string().nullable().optional(), confident: z.boolean() }).safeParse(JSON.parse(text || "{}"));
  if (!ans.success || !ans.data.confident || !ans.data.candidate_id) return null;
  return opts.references.some((r) => r.id === ans.data.candidate_id) ? ans.data.candidate_id : null;
}
