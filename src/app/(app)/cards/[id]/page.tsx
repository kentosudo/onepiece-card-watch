import { Suspense } from "react";
import Link from "next/link";
import { getCard } from "@/lib/cards/queries";
import { listListingsForCard } from "@/lib/listings/queries";
import { pickListingImage } from "@/lib/listings/image";
import { loadDailyPrices, loadExcludedListingIds, loadPricingContext } from "@/lib/pricing/queries";
import { dailySeries, evaluateCard } from "@/lib/pricing/summary";
import { PriceSummary } from "@/components/pricing/price-summary";
import { SalesPasteForm } from "@/components/cards/sales-paste-form";
import { PriceChart } from "@/components/pricing/price-chart";
import { ListingList } from "@/components/listings/listing-list";
import { FetchStatus } from "@/components/listings/fetch-status";
import { CardThumb } from "@/components/cards/card-thumb";
import { DeleteCardButton } from "@/components/cards/delete-card-button";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

async function CardDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [card, listings, ctx, excluded] = await Promise.all([
    getCard(id),
    listListingsForCard(id),
    loadPricingContext(),
    loadExcludedListingIds(id),
  ]);
  const levelDays = ctx.settings?.["deal.rules"].level_days ?? 90;
  const daily = await loadDailyPrices({ cardId: id, days: levelDays + 37, today: ctx.today });
  const result = ctx.settings
    ? evaluateCard({
        listings,
        daily,
        excludedIds: excluded,
        settings: ctx.settings,
        fx: ctx.fx,
        thresholdPct: card.alert_threshold_pct,
        today: ctx.today,
        withLevel: true,
      })
    : null;
  const evaluations = result ? Object.fromEntries(result.evaluations) : {};
  const series = dailySeries(daily, excluded, ctx.today, levelDays);

  return (
    <div className="space-y-6">
      <div className="flex gap-4">
        <div className="shrink-0 space-y-1">
          <CardThumb src={card.image_url ?? pickListingImage(listings, result?.summary.cheapest?.listingId)} alt={card.name} className="h-32 w-[92px]" />
          {!card.image_url && pickListingImage(listings) && <p className="w-[92px] text-center text-[10px] text-muted-foreground">出品の写真</p>}
        </div>
        <div className="min-w-0 space-y-2">
          <h1 className="text-xl font-bold leading-snug">{card.name}</h1>
          <p className="text-sm text-muted-foreground">
            {card.card_number}
            {card.set_name ? ` ・ ${card.set_name}` : ""}
          </p>
          <div className="flex flex-wrap gap-1.5">
            <Badge variant="secondary">
              {card.grading_company}
              {card.grade}
            </Badge>
            <Badge variant="secondary">{card.variant}</Badge>
            <Badge variant="secondary">{card.language === "ja" ? "日本語版" : card.language}</Badge>
            {card.needs_review && (
              <Badge className="bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200">要確認</Badge>
            )}
            {!card.is_active && <Badge variant="outline">監視停止中</Badge>}
          </div>
        </div>
      </div>

      {result ? (
        <section className="space-y-3">
          <h2 className="text-lg font-bold">価格と相場</h2>
          <PriceSummary summary={result.summary} minDays={ctx.settings!["deal.rules"].min_days} />
          <SalesPasteForm cardId={card.id} />
          <PriceChart series={series} marketJpy={result.summary.marketJpy} />
        </section>
      ) : (
        <p role="alert" className="rounded-2xl border border-amber-300 p-4 text-sm">
          {ctx.settingsError}（設定画面で確認してください）
        </p>
      )}

      <section className="space-y-3">
        <h2 className="text-lg font-bold">出品一覧</h2>
        <FetchStatus />
        <ListingList listings={listings} cardId={card.id} evaluations={evaluations} />
        <p className="text-xs text-muted-foreground">
          円への換算は{ctx.fxDate ? ` ${ctx.fxDate} の` : ""}為替レート（1日1回更新）を使っています。
        </p>
      </section>

      <dl className="space-y-3 rounded-2xl border p-4 text-sm">
        <div>
          <dt className="text-muted-foreground">お得判定の閾値</dt>
          <dd className="font-medium">
            {card.alert_threshold_pct
              ? `${card.alert_threshold_pct}%`
              : `全体設定に従う（${ctx.settings?.["deal.rules"].default_threshold_pct ?? "—"}%）`}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">検索キーワード</dt>
          <dd className="font-medium">{card.search_keywords.length ? card.search_keywords.join("、") : "なし"}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">除外キーワード</dt>
          <dd className="font-medium">{card.exclude_keywords.length ? card.exclude_keywords.join("、") : "なし"}</dd>
        </div>
        {card.memo && (
          <div>
            <dt className="text-muted-foreground">メモ</dt>
            <dd className="whitespace-pre-wrap font-medium">{card.memo}</dd>
          </div>
        )}
      </dl>

      <Link
        href={`/portfolio/new?card=${card.id}`}
        className={buttonVariants({ variant: "outline", className: "h-11 w-full text-base" })}
      >
        持っているカードとして登録（ポートフォリオ）
      </Link>

      <div className="flex gap-3">
        <Link
          href={`/cards/${card.id}/edit`}
          className={buttonVariants({ className: "h-11 flex-1 text-base font-bold" })}
        >
          編集
        </Link>
        <DeleteCardButton id={card.id} name={card.name} />
      </div>
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex gap-4">
        <Skeleton className="h-32 w-[92px]" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-6 w-3/4" />
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-5 w-2/3" />
        </div>
      </div>
      <Skeleton className="h-40 w-full" />
    </div>
  );
}

export default function CardPage({ params }: PageProps<"/cards/[id]">) {
  return (
    <div className="space-y-4">
      <Link href="/watchlist" className="inline-flex min-h-11 items-center text-sm text-blue-700 dark:text-blue-400">
        ‹ ウォッチリスト
      </Link>
      <Suspense fallback={<DetailSkeleton />}>
        <CardDetail params={params} />
      </Suspense>
    </div>
  );
}
