import Link from "next/link";
import { Sparkles } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { buttonVariants } from "@/components/ui/button";

export default function HomePage() {
  return (
    <div className="space-y-4">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold">今お得な出品</h1>
        <p className="text-sm text-muted-foreground">基準相場より安い出品を、お得な順に表示します</p>
      </header>
      <EmptyState
        icon={<Sparkles />}
        title="まだお得な出品はありません"
        description="まずはウォッチリストに監視したいカードを登録しましょう。相場のデータが3日分たまると、お得な出品がここに並びます。"
        action={
          <Link href="/watchlist" className={buttonVariants({ className: "mt-2 h-11 px-5 text-base" })}>
            カードを登録する
          </Link>
        }
      />
    </div>
  );
}
