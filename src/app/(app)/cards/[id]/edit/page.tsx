import { Suspense } from "react";
import Link from "next/link";
import { getCard } from "@/lib/cards/queries";
import { CardForm } from "@/components/cards/card-form";
import { Skeleton } from "@/components/ui/skeleton";
import { updateCard } from "../../actions";

async function EditForm({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const card = await getCard(id);
  return (
    <>
      <Link href={`/cards/${card.id}`} className="inline-flex min-h-11 items-center text-sm text-blue-700 dark:text-blue-400">
        ‹ {card.name}
      </Link>
      <h1 className="text-2xl font-bold">カードを編集</h1>
      <CardForm
        action={updateCard.bind(null, card.id)}
        card={card}
        submitLabel="保存する"
        cancelHref={`/cards/${card.id}`}
      />
    </>
  );
}

export default function EditCardPage({ params }: PageProps<"/cards/[id]/edit">) {
  return (
    <div className="space-y-5">
      <Suspense
        fallback={
          <div className="space-y-4">
            <Skeleton className="h-8 w-40" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        }
      >
        <EditForm params={params} />
      </Suspense>
    </div>
  );
}
