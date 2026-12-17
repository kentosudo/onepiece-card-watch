import { Suspense } from "react";
import Link from "next/link";
import { Eye, FileUp, Plus } from "lucide-react";
import { listCards } from "@/lib/cards/queries";
import { EmptyState } from "@/components/empty-state";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { WatchlistView } from "./watchlist-view";
import { FetchStatus } from "@/components/listings/fetch-status";

async function WatchlistContent() {
  const cards = await listCards();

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

  return (
    <>
      <FetchStatus />
      <WatchlistView cards={cards} />
      <p className="text-xs text-muted-foreground">
        最安値・基準相場・相場水準・7日の推移は、価格の取得が始まると表示されます（フェーズ3〜4）。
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
