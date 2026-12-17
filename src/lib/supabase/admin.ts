import "server-only";
import { createClient } from "@supabase/supabase-js";

/**
 * 秘密キー（RLS を通らない）で DB を使う。ログインしていない処理（LINE の Webhook など）専用。
 * 画面の表示には使わない。必ず user_id を明示して読み書きする。
 */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error("SUPABASE_SECRET_KEY が設定されていません");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
