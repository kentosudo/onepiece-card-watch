/** 取得・通知スクリプトで共通に使うもの */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { buildAlertMessage } from "../../src/lib/notify/flex";
import { pushLine } from "../../src/lib/notify/line";
import { isQuietHour, notifySettingsSchema } from "../../src/lib/notify/select";

export function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) {
    console.error(`環境変数 ${name} がありません（.env.local または GitHub Secrets に設定してください）`);
    process.exit(1);
  }
  return v;
}

export function createDb(): SupabaseClient {
  return createClient(requireEnv("NEXT_PUBLIC_SUPABASE_URL"), requireEnv("SUPABASE_SECRET_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function loadSettingsMap(db: SupabaseClient, userId: string, gameId: string): Promise<Map<string, unknown>> {
  const { data, error } = await db.from("settings").select("key, value").eq("user_id", userId).eq("game_id", gameId);
  if (error) throw new Error(`設定を読めませんでした: ${error.message}`);
  return new Map((data ?? []).map((r) => [r.key as string, r.value as unknown]));
}

/** 通知先の LINE ユーザーID（Webhook で保存した値 → なければ環境変数） */
export function lineRecipient(settings: Map<string, unknown>): string | null {
  const v = settings.get("notify.line_user_id");
  if (typeof v === "string" && v.startsWith("U")) return v;
  return process.env.LINE_TO_USER_ID || null;
}

/**
 * 取得のブロック・エラーを LINE で知らせる。同じ内容は alert_cooldown_hours 時間に1回まで。
 * LINE の設定がまだなら何もしない（ログには残る）。失敗しても本体の処理は止めない。
 */
export async function sendAlert(db: SupabaseClient, userId: string, gameId: string, text: string): Promise<void> {
  try {
    const token = process.env.LINE_CHANNEL_ACCESS_TOKEN;
    const settings = await loadSettingsMap(db, userId, gameId);
    const to = lineRecipient(settings);
    const parsed = notifySettingsSchema.safeParse(settings.get("notify.line"));
    if (!token || !to || !parsed.success || !parsed.data.enabled) {
      console.warn("LINE の設定がまだないため、エラーの通知は送りませんでした");
      return;
    }
    const s = parsed.data;
    if (isQuietHour(new Date(), s)) return;
    const since = new Date(Date.now() - s.alert_cooldown_hours * 3600e3).toISOString();
    const { data: recent } = await db
      .from("line_messages")
      .select("id")
      .eq("user_id", userId)
      .eq("kind", "alert")
      .eq("status", "sent")
      .eq("summary", text.slice(0, 200))
      .gte("sent_at", since)
      .limit(1);
    if (recent?.length) return;
    await pushLine(token, to, [buildAlertMessage(text)]);
    await db.from("line_messages").insert({ user_id: userId, game_id: gameId, kind: "alert", status: "sent", summary: text.slice(0, 200) });
  } catch (e) {
    console.error("エラーの通知を送れませんでした:", e instanceof Error ? e.message : e);
  }
}
