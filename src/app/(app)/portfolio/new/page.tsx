import { Suspense } from "react";
import Link from "next/link";
import { listCards } from "@/lib/cards/queries";
import { toJstDate } from "@/lib/pricing/market";
import { HoldingForm } from "@/components/portfolio/holding-form";
import { Skeleton } from "@/components/ui/skeleton";
import { createHolding } from "../actions";

async function NewHolding({ searchParams }: { searchParams: Promise<{ card?: string }> }) {
  const [{ card }, cards] = await Promise.all([searchParams, listCards()]);
  const options = cards.map((c) => ({ id: c.id, label: `${c.card_number} ${c.name}（${c.variant}）` }));
  if (options.length === 0) {
    return (
      <p className="rounded-xl border p-4 text-sm">
        先にウォッチリストにカードを登録してください。{" "}
        <Link href="/cards/new" className="text-blue-700 underline dark:text-blue-400">
          カードを追加する
        </Link>
      </p>
    );
  }
  return <HoldingForm action={createHolding} cards={options} defaultCardId={card} today={toJstDate(new Date())} submitLabel="登録する" />;
}

export default function NewHoldingPage({ searchParams }: PageProps<"/portfolio/new">) {
  return (
    <div className="space-y-5">
      <Link href="/portfolio" className="inline-flex min-h-11 items-center text-sm text-blue-700 dark:text-blue-400">
        ‹ ポートフォリオ
      </Link>
      <h1 className="text-2xl font-bold">所有カードを登録</h1>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <NewHolding searchParams={searchParams as Promise<{ card?: string }>} />
      </Suspense>
    </div>
  );
}
