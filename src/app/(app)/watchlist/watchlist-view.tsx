"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronRight, Search } from "lucide-react";
import { DEFAULT_VARIANT, type Card } from "@/lib/cards/schema";
import { CardThumb } from "@/components/cards/card-thumb";
import { Input } from "@/components/ui/input";

type Filter = "all" | "review" | "paused";

export function WatchlistView({ cards }: { cards: Card[] }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");

  const reviewCount = cards.filter((c) => c.needs_review).length;
  const pausedCount = cards.filter((c) => !c.is_active).length;

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return cards.filter((c) => {
      if (filter === "review" && !c.needs_review) return false;
      if (filter === "paused" && c.is_active) return false;
      if (!q) return true;
      return [c.name, c.card_number, c.set_name ?? "", c.variant].some((s) => s.toLowerCase().includes(q));
    });
  }, [cards, query, filter]);

  const chips: { id: Filter; label: string }[] = [
    { id: "all", label: `すべて ${cards.length}` },
    ...(reviewCount ? [{ id: "review" as const, label: `要確認 ${reviewCount}` }] : []),
    ...(pausedCount ? [{ id: "paused" as const, label: `停止中 ${pausedCount}` }] : []),
  ];

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          type="search"
          aria-label="カードを探す"
          placeholder="カード名・番号で探す（例 OP05-119）"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="h-11 pl-9 text-base"
        />
      </div>

      {chips.length > 1 && (
        <div className="flex gap-2">
          {chips.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setFilter(c.id)}
              aria-pressed={filter === c.id}
              className={
                "h-9 rounded-full border px-4 text-sm " +
                (filter === c.id ? "border-foreground bg-foreground text-background" : "bg-background")
              }
            >
              {c.label}
            </button>
          ))}
        </div>
      )}

      {shown.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">条件に合うカードがありません</p>
      ) : (
        <ul className="divide-y overflow-hidden rounded-2xl border">
          {shown.map((c) => (
            <li key={c.id}>
              <Link href={`/cards/${c.id}`} className="flex items-center gap-3 px-3 py-3 active:bg-muted">
                <CardThumb src={c.image_url} alt="" className="h-[62px] w-11" />
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className={"truncate font-medium " + (c.is_active ? "" : "text-muted-foreground")}>{c.name}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {c.card_number}
                    {c.set_name ? ` ・ ${c.set_name}` : ""}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {c.variant !== DEFAULT_VARIANT && (
                      <span className="rounded-full bg-blue-100 px-2 text-[11px] text-blue-900 dark:bg-blue-900/40 dark:text-blue-200">
                        {c.variant}
                      </span>
                    )}
                    {c.needs_review && (
                      <span className="rounded-full bg-amber-100 px-2 text-[11px] text-amber-900 dark:bg-amber-900/40 dark:text-amber-200">
                        要確認
                      </span>
                    )}
                    {!c.is_active && (
                      <span className="rounded-full border px-2 text-[11px] text-muted-foreground">監視停止中</span>
                    )}
                  </div>
                </div>
                <div className="w-20 text-right">
                  <p className="text-[10px] text-muted-foreground">現在の最安値</p>
                  <p className="text-sm font-bold text-muted-foreground">—</p>
                </div>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
