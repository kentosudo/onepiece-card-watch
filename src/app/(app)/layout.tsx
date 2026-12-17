import type { ReactNode } from "react";
import { BottomNav } from "@/components/bottom-nav";

// ログイン後の画面共通の枠（下部タブ付き）
export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 pt-6 pb-28">{children}</main>
      <BottomNav />
    </>
  );
}
