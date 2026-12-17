import { Suspense } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { logout } from "@/app/login/actions";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ThemeSwitcher } from "@/components/theme-switcher";
import { LineSection } from "./line-section";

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

      <Link href="/settings/values" className="flex min-h-14 items-center justify-between rounded-2xl border px-4">
        <span>
          <span className="block font-bold">手数料・判定の設定</span>
          <span className="text-xs text-muted-foreground">送料・手数料・関税・お得判定・除外キーワード</span>
        </span>
        <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
      </Link>

      <Suspense fallback={<Skeleton className="h-40 w-full rounded-2xl" />}>
        <LineSection />
      </Suspense>

      <section className="space-y-3 rounded-2xl border p-4">
        <h2 className="font-bold">画面の色</h2>
        <ThemeSwitcher />
        <p className="text-xs text-muted-foreground">この端末にだけ保存されます</p>
      </section>
    </div>
  );
}
