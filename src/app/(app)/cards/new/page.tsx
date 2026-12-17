import Link from "next/link";
import { CardForm } from "@/components/cards/card-form";
import { createCard } from "../actions";

export default function NewCardPage() {
  return (
    <div className="space-y-5">
      <Link href="/watchlist" className="inline-flex min-h-11 items-center text-sm text-blue-700 dark:text-blue-400">
        ‹ ウォッチリスト
      </Link>
      <h1 className="text-2xl font-bold">カードを追加</h1>
      <p className="text-sm text-muted-foreground">
        まとめて登録したいときは{" "}
        <Link href="/cards/import" className="text-blue-700 underline dark:text-blue-400">
          CSVから一括登録
        </Link>
      </p>
      <CardForm action={createCard} submitLabel="追加する" cancelHref="/watchlist" />
    </div>
  );
}
