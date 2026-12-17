import { createAdminClient } from "@/lib/supabase/admin";
import { replyLine, verifyLineSignature } from "@/lib/notify/line";
import { recordSales } from "@/lib/sales/record";

// 画像の読み取り（Gemini）に数秒〜十数秒かかるため、長めに待てるようにする
export const maxDuration = 60;

/**
 * LINE の Webhook（LINE Developers の「Webhook URL」に
 *   https://onepiece-card-watch.vercel.app/api/line/webhook
 * を登録する）。署名を確かめてから、友だち追加・メッセージを受けたら
 * そのユーザーを通知の送り先として保存する（このアプリの利用者は1人だけの前提）。
 * 登録済みの送り先から画像が届いたら、スニダンの販売履歴のスクショとして読み取り、売れた価格を記録する。
 */

type LineEvent = {
  type: string;
  replyToken?: string;
  source?: { type: string; userId?: string };
  message?: { type: string; id?: string; text?: string };
};

export async function POST(request: Request) {
  const secret = process.env.LINE_CHANNEL_SECRET ?? "";
  const raw = await request.text(); // 署名は加工前の本文で確かめる
  if (!verifyLineSignature(raw, request.headers.get("x-line-signature"), secret)) {
    return new Response("invalid signature", { status: 401 });
  }

  let events: LineEvent[] = [];
  try {
    events = (JSON.parse(raw) as { events?: LineEvent[] }).events ?? [];
  } catch {
    return new Response("bad request", { status: 400 });
  }

  const token = process.env.LINE_CHANNEL_ACCESS_TOKEN ?? "";
  for (const ev of events) {
    const userId = ev.source?.type === "user" ? ev.source.userId : undefined;
    if (!userId || (ev.type !== "follow" && ev.type !== "message")) continue;

    let reply = "";
    try {
      reply =
        ev.type === "message" && ev.message?.type === "image" && ev.message.id
          ? await handleSalesImage(userId, ev.message.id, token)
          : await registerRecipient(userId);
    } catch (e) {
      console.error("LINE の送り先を保存できませんでした", e);
      reply = "登録に失敗しました。時間をおいて、もう一度メッセージを送ってください。";
    }
    if (ev.replyToken && token) {
      // 応答メッセージは無料プランの通数に数えない
      await replyLine(token, ev.replyToken, [{ type: "text", text: reply }]).catch((e) => console.error(e));
    }
  }
  return new Response("ok");
}

/** このアプリの利用者（1人だけの前提）。2人以上なら null */
async function getOwner(db: ReturnType<typeof createAdminClient>): Promise<string | null> {
  const { data, error } = await db.auth.admin.listUsers({ page: 1, perPage: 2 });
  if (error) throw error;
  return data.users.length === 1 ? data.users[0].id : null;
}

/** スニダンの販売履歴のスクショを読み取って記録する（登録済みの送り先からの画像だけ） */
async function handleSalesImage(lineUserId: string, messageId: string, token: string): Promise<string> {
  const db = createAdminClient();
  const owner = await getOwner(db);
  if (!owner) return "このアプリの利用者が1人ではないため、画像を受け付けられません。";
  const { data: current } = await db
    .from("settings")
    .select("value")
    .eq("user_id", owner)
    .eq("game_id", "onepiece")
    .eq("key", "notify.line_user_id")
    .maybeSingle();
  if (current?.value !== lineUserId) return "画像は、通知の送り先に登録したLINEからだけ受け付けています。";

  // LINE に届いた画像を取り出す（公式の取得口）
  const res = await fetch(`https://api-data.line.me/v2/bot/message/${encodeURIComponent(messageId)}/content`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return `画像を受け取れませんでした（${res.status}）。もう一度送ってください。`;
  const mimeType = res.headers.get("content-type")?.split(";")[0] || "image/jpeg";
  const base64 = Buffer.from(await res.arrayBuffer()).toString("base64");
  try {
    const r = await recordSales(db, { userId: owner, gameId: "onepiece" }, { image: { mimeType, base64 } });
    return r.ok ? `記録しました。\n${r.message}` : r.message;
  } catch (e) {
    console.error("販売履歴の記録に失敗", e);
    return `読み取りに失敗しました: ${e instanceof Error ? e.message.slice(0, 150) : "不明なエラー"}`;
  }
}

async function registerRecipient(lineUserId: string): Promise<string> {
  const db = createAdminClient();
  const owner = await getOwner(db);
  if (!owner) return "このアプリの利用者が1人ではないため、自動登録できません。";

  const { data: current } = await db
    .from("settings")
    .select("value")
    .eq("user_id", owner)
    .eq("game_id", "onepiece")
    .eq("key", "notify.line_user_id")
    .maybeSingle();
  if (current?.value && current.value !== lineUserId) {
    return "通知の送り先はすでに別のLINEアカウントに登録されています。変更はアプリの設定から行ってください。";
  }
  if (current?.value === lineUserId) return "通知はこのLINEに届きます（登録済み）。";

  const { error: upErr } = await db.from("settings").upsert({
    user_id: owner,
    game_id: "onepiece",
    key: "notify.line_user_id",
    value: lineUserId,
    description: "LINE 通知の送り先（友だち追加したときに自動で保存）",
    needs_review: false,
  });
  if (upErr) throw upErr;
  return "登録しました。お得な出品が見つかると、このLINEに通知が届きます。";
}
