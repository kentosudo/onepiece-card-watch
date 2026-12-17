"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { pushLine } from "@/lib/notify/line";
import { createAdminClient } from "@/lib/supabase/admin";

/** LINE にテストメッセージを送る（無料プランの通数を1通使う） */
export async function sendTestLine(): Promise<{ ok: boolean; message: string }> {
  const token = process.env.LINE_CHANNEL_ACCESS_TOKEN;
  if (!token) return { ok: false, message: "LINE のアクセストークンがまだ設定されていません" };

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return { ok: false, message: "ログインし直してください" };

  const { data } = await supabase.from("settings").select("value").eq("key", "notify.line_user_id").maybeSingle();
  const to = typeof data?.value === "string" ? data.value : process.env.LINE_TO_USER_ID;
  if (!to) return { ok: false, message: "送り先がまだ登録されていません（LINE で公式アカウントを友だち追加してください）" };

  try {
    await pushLine(token, to, [{ type: "text", text: "✅ ワンピカード相場ウォッチ: テスト通知です。お得な出品が見つかると、このように届きます。" }]);
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "送れませんでした" };
  }
  // 月の通数に数えるため記録する（画面からは書けない表なので秘密キーで書く）
  try {
    await createAdminClient()
      .from("line_messages")
      .insert({ user_id: userId, game_id: "onepiece", kind: "test", status: "sent", summary: "テスト通知" });
  } catch (e) {
    console.error("テスト通知の記録に失敗", e);
  }
  revalidatePath("/settings");
  return { ok: true, message: "送りました。LINE を確認してください" };
}
