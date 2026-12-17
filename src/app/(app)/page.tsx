import { Suspense } from "react";
import Link from "next/link";
import { ChevronRight, ExternalLink, Sparkles } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { listCards } from "@/lib/cards/queries";
import { listActiveListings } from "@/lib/listings/queries";
import { loadDailyPrices, loadExcludedListingIds, loadPricingContext } from "@/lib/pricing/queries";
import { evaluateCard } from "@/lib/pricing/summary";
import { CardThumb } from "@/components/cards/card-thumb";
import { DealBadge, formatYen } from "@/components/pricing/deal-badge";
import { SITE_LABELS } from "@/components/listings/site-label";

async function DealList() {
  const [cards, listings, ctx, excluded] = await Promise.all([
    listCards(),
    listActiveListings(),
    loadPricingContext(),
    loadExcludedListingIds(),
  ]);

  if (cards.length === 0) {
    return (
      <EmptyState
        icon={<Sparkles />}
        title="まだお得な出品はありません"
        description="まずはウォッチリストに監視したいカードを登録しましょう。出品が見つかると、3サイトの最安値と比べてお得な出品がここに並びます。"
        action={
          <Link href="/watchlist" className={buttonVariants({ className: "mt-2 h-11 px-5 text-base" })}>
            カードを登録する
          </Link>
        }
      />
    );
  }

  const deals: {
    key: string;
    card: (typeof cards)[number];
    listing: (typeof listings)[number];
    total: number;
    market: number;
    rank: "great" | "good";
    discount: number;
  }[] = [];
  if (ctx.settings) {
    const daily = await loadDailyPrices({ days: ctx.settings["deal.rules"].market_days, today: ctx.today });
    for (const card of cards.filter((c) => c.is_active)) {
      const cardListings = listings.filter((l) => l.card_id === card.id);
      if (cardListings.length === 0) continue;
      const { evaluations } = evaluateCard({
        listings: cardListings,
        daily: daily.filter((d) => d.cardId === card.id),
        excludedIds: excluded,
        settings: ctx.settings,
        fx: ctx.fx,
        thresholdPct: card.alert_threshold_pct,
        today: ctx.today,
      });
      for (const l of cardListings) {
        const ev = evaluations.get(l.id);
        if (ev?.rank && ev.effective.totalJpy !== null && ev.marketJpy !== null && ev.discountPct !== null) {
          deals.push({ key: l.id, card, listing: l, total: ev.effective.totalJpy, market: ev.marketJpy, rank: ev.rank, discount: ev.discountPct });
        }
      }
    }
  }
  deals.sort((a, b) => b.discount - a.discount);

  if (deals.length === 0) {
    return (
      <EmptyState
        icon={<Sparkles />}
        title="いまお得な出品はありません"
        description="相場より安い出品が見つかると、ここにお得な順で並びます。相場は直近30日に売れた価格（スニダンの販売履歴・メルカリ）の最安値です（記録がないうちは3サイトの今の最安値で代用）。"
        action={
          <Link href="/watchlist" className={buttonVariants({ variant: "outline", className: "mt-2 h-11 px-5 text-base" })}>
            ウォッチリストを見る
          </Link>
        }
      />
    );
  }

  return (
    <ul className="space-y-3">
      {deals.map((d) => (
        <li key={d.key} className="overflow-hidden rounded-2xl border">
          <Link href={`/cards/${d.card.id}`} className="flex gap-3 p-3 active:bg-muted">
            <CardThumb src={d.listing.image_url ?? d.card.image_url} alt="" className="h-[74px] w-[53px]" />
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <DealBadge rank={d.rank} discountPct={d.discount} />
                <span className="rounded-full border px-2">{SITE_LABELS[d.listing.site]}</span>
              </div>
              <p className="truncate font-medium">{d.card.name || d.card.card_number}</p>
              <p className="text-xs text-muted-foreground">
                {d.card.card_number} ・ {d.card.variant}
              </p>
              <p className="text-sm">
                <span className="text-xs text-muted-foreground">実質 </span>
                <b className="text-lg">{formatYen(d.total)}</b>
                <span className="ml-2 text-xs text-muted-foreground">
                  相場 {formatYen(d.market)}（{formatYen(d.market - d.total)} 安い）
                </span>
              </p>
            </div>
            <ChevronRight className="size-4 shrink-0 self-center text-muted-foreground" aria-hidden />
          </Link>
          <a
            href={d.listing.url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex h-11 items-center justify-center gap-1 border-t text-sm text-blue-700 dark:text-blue-400"
          >
            {SITE_LABELS[d.listing.site]}で出品を見る <ExternalLink className="size-3.5" aria-hidden />
          </a>
        </li>
      ))}
    </ul>
  );
}

export default function HomePage() {
  return (
    <div className="space-y-4">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold">今お得な出品</h1>
        <p className="text-sm text-muted-foreground">相場より安い出品を、お得な順に表示します</p>
      </header>
      <Suspense
        fallback={
          <div className="space-y-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-28 w-full rounded-2xl" />
            ))}
          </div>
        }
      >
        <DealList />
      </Suspense>
    </div>
  );
}
