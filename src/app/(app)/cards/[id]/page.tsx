import { Suspense } from "react";
import Link from "next/link";
import { getCard } from "@/lib/cards/queries";
import { listListingsForCard } from "@/lib/listings/queries";
import { ListingList } from "@/components/listings/listing-list";
import { FetchStatus } from "@/components/listings/fetch-status";
import { CardThumb } from "@/components/cards/card-thumb";
import { DeleteCardButton } from "@/components/cards/delete-card-button";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

async function CardDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [card, listings] = await Promise.all([getCard(id), listListingsForCard(id)]);

  return (
    <div className="space-y-6">
      <div className="flex gap-4">
        <CardThumb src={card.image_url} alt={card.name} className="h-32 w-[92px]" />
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

      <section className="space-y-3">
        <h2 className="text-lg font-bold">出品一覧</h2>
        <FetchStatus />
        <ListingList listings={listings} cardId={card.id} />
        <p className="text-xs text-muted-foreground">
          価格はサイトの通貨のままです。円に換算した実質支払額と相場のグラフは、フェーズ4で表示されます。
        </p>
      </section>

      <dl className="space-y-3 rounded-2xl border p-4 text-sm">
        <div>
          <dt className="text-muted-foreground">お得判定の閾値</dt>
          <dd className="font-medium">
            {card.alert_threshold_pct ? `${card.alert_threshold_pct}%` : "全体設定に従う（15%）"}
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
