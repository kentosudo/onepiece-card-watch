import { createServerClient } from "@supabase/ssr";
import { io } from "next/cache";
import { cookies } from "next/headers";

// サーバー側（Server Component / Server Action / Route Handler）で使う Supabase クライアント。
// リクエストごとに新しく作る。
export async function createClient() {
  const cookieStore = await cookies();
  // Supabase はログインの有効期限を確かめるため現在時刻を読む。
  // Next.js 16 では「ここから先はアクセスごとに動く」と io() で伝える必要がある
  await io();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            // Server Component から呼ばれた場合は書き込めないが、proxy がセッションを更新するので問題ない
          }
        },
      },
    },
  );
}
