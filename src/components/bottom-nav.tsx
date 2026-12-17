"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Eye, House, LineChart, Settings } from "lucide-react";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/", label: "ホーム", icon: House },
  { href: "/watchlist", label: "ウォッチ", icon: Eye },
  { href: "/portfolio", label: "ポートフォリオ", icon: LineChart },
  { href: "/settings", label: "設定", icon: Settings },
] as const;

/** 下部タブ本体。pathname が null のとき（読み込み中）はどのタブも強調しない */
export function BottomNavBar({ pathname }: { pathname: string | null }) {
  return (
    <nav
      aria-label="メインメニュー"
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
    >
      <ul className="mx-auto grid max-w-2xl grid-cols-4">
        {TABS.map(({ href, label, icon: Icon }) => {
          const active =
            pathname === null
              ? false
              : href === "/"
              ? pathname === "/"
              : pathname.startsWith(href) || (href === "/watchlist" && pathname.startsWith("/cards"));
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-16 flex-col items-center justify-center gap-1 text-[11px]",
                  active ? "font-bold text-blue-700 dark:text-blue-400" : "text-muted-foreground",
                )}
              >
                <Icon className="size-6" aria-hidden />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** 今いる画面のタブを強調する下部タブ。URL を読むので、レイアウト側で <Suspense> に入れて使う */
export function BottomNav() {
  return <BottomNavBar pathname={usePathname()} />;
}
