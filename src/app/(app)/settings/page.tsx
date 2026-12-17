import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { logout } from "@/app/login/actions";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

async function AccountEmail() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const email = typeof data?.claims?.email === "string" ? data.claims.email : "";
  return <p className="text-sm text-muted-foreground">ログイン中: {email}</p>;
}

export default function SettingsPage() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">設定</h1>

      <section className="space-y-3 rounded-2xl border p-4">
        <h2 className="font-bold">アカウント</h2>
        <Suspense fallback={<Skeleton className="h-5 w-56" />}>
          <AccountEmail />
        </Suspense>
        <form action={logout}>
          <Button type="submit" variant="outline" className="h-11 px-5">
            ログアウト
          </Button>
        </form>
      </section>

      <p className="text-sm text-muted-foreground">
        手数料・税・為替の設定値、LINE通知、取得状況は、今後のフェーズで追加します。
      </p>
    </div>
  );
}
