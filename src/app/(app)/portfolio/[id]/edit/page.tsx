import { Suspense } from "react";
import Link from "next/link";
import { listCards } from "@/lib/cards/queries";
import { getHolding } from "@/lib/portfolio/queries";
import { toJstDate } from "@/lib/pricing/market";
import { HoldingForm } from "@/components/portfolio/holding-form";
import { DeleteHoldingButton } from "@/components/portfolio/delete-holding-button";
import { Skeleton } from "@/components/ui/skeleton";
import { updateHolding } from "../../actions";

async function EditHolding({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [holding, cards] = await Promise.all([getHolding(id), listCards()]);
  const options = cards.map((c) => ({ id: c.id, label: `${c.card_number} ${c.name}（${c.variant}）` }));
  return (
    <>
      <HoldingForm action={updateHolding.bind(null, holding.id)} cards={options} holding={holding} today={toJstDate(new Date())} submitLabel="保存する" />
      <div className="border-t pt-5">
        <DeleteHoldingButton id={holding.id} cardId={holding.card_id} name={holding.card.name} />
      </div>
    </>
  );
}

export default function EditHoldingPage({ params }: PageProps<"/portfolio/[id]/edit">) {
  return (
    <div className="space-y-5">
      <Link href="/portfolio" className="inline-flex min-h-11 items-center text-sm text-blue-700 dark:text-blue-400">
        ‹ ポートフォリオ
      </Link>
      <h1 className="text-2xl font-bold">所有カードを編集</h1>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <EditHolding params={params} />
      </Suspense>
    </div>
  );
}
