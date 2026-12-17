import { createAdminClient } from "@/lib/supabase/admin";
import { replyLine, verifyLineSignature } from "@/lib/notify/line";

/**
 * LINE の Webhook（LINE Developers の「Webhook URL」に
 *   https://onepiece-card-watch.vercel.app/api/line/webhook
 * を登録する）。署名を確かめてから、友だち追加・メッセージを受けたら
 * そのユーザーを通知の送り先として保存する（このアプリの利用者は1人だけの前提）。
 */

type LineEvent = {
  type: string;
  replyToken?: string;
  source?: { type: string; userId?: string };
  message?: { type: string; text?: string };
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
      reply = await registerRecipient(userId);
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

async function registerRecipient(lineUserId: string): Promise<string> {
  const db = createAdminClient();
  const { data, error } = await db.auth.admin.listUsers({ page: 1, perPage: 2 });
  if (error) throw error;
  if (data.users.length !== 1) return "このアプリの利用者が1人ではないため、自動登録できません。";
  const owner = data.users[0].id;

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
