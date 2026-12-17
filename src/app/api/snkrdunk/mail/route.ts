import { createAdminClient } from "@/lib/supabase/admin";
import { findOwnerByToken, ingestSnkrdunkMails, type IncomingMail } from "@/lib/snkrdunk/ingest";

/**
 * スニダンのお知らせメールの受け口。Kento さんの Gmail に置いた自動処理（Google Apps Script）が
 * 新しいメールの件名・本文をここへ送る。合言葉（x-ingest-token）が設定「snkrdunk.mail」と合うときだけ受け付ける。
 * スニダンのサイトにはアクセスしない（メールの内容だけを使う）。
 */
export async function POST(request: Request) {
  const db = createAdminClient();
  const owner = await findOwnerByToken(db, request.headers.get("x-ingest-token") ?? "");
  if (!owner) return Response.json({ error: "unauthorized" }, { status: 401 });

  let mails: IncomingMail[];
  try {
    const body = (await request.json()) as { mails?: IncomingMail[] };
    mails = (body.mails ?? []).filter((m) => typeof m?.id === "string" && typeof m.subject === "string" && typeof m.body === "string").slice(0, 50);
  } catch {
    return Response.json({ error: "bad request" }, { status: 400 });
  }

  try {
    const out = await ingestSnkrdunkMails(db, owner, mails, {
      lineToken: process.env.LINE_CHANNEL_ACCESS_TOKEN,
      appUrl: process.env.APP_URL || "https://onepiece-card-watch.vercel.app",
    });
    return Response.json(out);
  } catch (e) {
    console.error(e);
    return Response.json({ error: "取り込みに失敗しました" }, { status: 500 });
  }
}
