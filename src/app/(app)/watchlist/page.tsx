import { Suspense } from "react";
import Link from "next/link";
import { Eye, FileUp, Plus } from "lucide-react";
import { listCards } from "@/lib/cards/queries";
import { listActiveListings } from "@/lib/listings/queries";
import { loadDailyPrices, loadExcludedListingIds, loadPricingContext } from "@/lib/pricing/queries";
import { evaluateCard } from "@/lib/pricing/summary";
import { pickListingImage } from "@/lib/listings/image";
import type { CardPriceInfo } from "./watchlist-view";
import { EmptyState } from "@/components/empty-state";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { WatchlistView } from "./watchlist-view";
import { FetchStatus } from "@/components/listings/fetch-status";

async function WatchlistContent() {
  const [cards, listings, ctx, excluded] = await Promise.all([
    listCards(),
    listActiveListings(),
    loadPricingContext(),
    loadExcludedListingIds(),
  ]);

  if (cards.length === 0) {
    return (
      <EmptyState
        icon={<Eye />}
        title="監視中のカードはまだありません"
        description="監視したいコミパラPSA10のカードを登録しましょう。1枚ずつでも、CSVでまとめてでも登録できます。"
        action={
          <div className="mt-2 flex w-full max-w-xs flex-col gap-2">
            <Link href="/cards/new" className={buttonVariants({ className: "h-11 text-base" })}>
              1枚ずつ追加する
            </Link>
            <Link href="/cards/import" className={buttonVariants({ variant: "outline", className: "h-11 text-base" })}>
              CSVでまとめて登録する
            </Link>
          </div>
        }
      />
    );
  }

  const prices: Record<string, CardPriceInfo> = {};
  for (const c of cards) {
    prices[c.id] = { imageUrl: pickListingImage(listings.filter((l) => l.card_id === c.id)), cheapestJpy: null, marketJpy: null, rank: null, discountPct: null };
  }
  if (ctx.settings) {
    const daily = await loadDailyPrices({ days: ctx.settings["deal.rules"].market_days, today: ctx.today });
    for (const c of cards) {
      const { summary } = evaluateCard({
        listings: listings.filter((l) => l.card_id === c.id),
        daily: daily.filter((d) => d.cardId === c.id),
        excludedIds: excluded,
        settings: ctx.settings,
        fx: ctx.fx,
        thresholdPct: c.alert_threshold_pct,
        today: ctx.today,
      });
      prices[c.id] = {
        imageUrl: pickListingImage(listings.filter((l) => l.card_id === c.id), summary.cheapest?.listingId),
        cheapestJpy: summary.cheapest?.totalJpy ?? null,
        marketJpy: summary.marketSource === "lowest_now" ? null : summary.marketJpy,
        rank: summary.bestRank,
        discountPct: summary.bestDiscountPct,
      };
    }
  }

  return (
    <>
      <FetchStatus />
      <WatchlistView cards={cards} prices={prices} />
      <p className="text-xs text-muted-foreground">
        最安値は送料・手数料・関税などを含めた実質の金額（円）です。相場は直近30日に売れた価格（スニダンの販売履歴・メルカリ）の最安値です（記録がないうちは3サイトの今の最安値で代用）。
      </p>
    </>
  );
}

function ListSkeleton() {
  return (
    <div className="space-y-3">
      <Skeleton className="h-11 w-full" />
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="flex items-center gap-3">
          <Skeleton className="h-[62px] w-11" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-3 w-1/3" />
          </div>
        </div>
      ))}
    </div>
  );
}

export default function WatchlistPage() {
  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">ウォッチリスト</h1>
        <div className="flex gap-2">
          <Link
            href="/cards/import"
            aria-label="CSVから一括登録"
            className={buttonVariants({ variant: "outline", size: "icon-lg", className: "size-10" })}
          >
            <FileUp className="size-5" aria-hidden />
          </Link>
          <Link href="/cards/new" className={buttonVariants({ className: "h-10 gap-1 px-3 text-sm font-bold" })}>
            <Plus className="size-4" aria-hidden />
            カード追加
          </Link>
        </div>
      </header>
      <Suspense fallback={<ListSkeleton />}>
        <WatchlistContent />
      </Suspense>
    </div>
  );
}
