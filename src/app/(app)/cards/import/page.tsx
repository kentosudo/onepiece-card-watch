import Link from "next/link";
import { ImportForm } from "./import-form";

export default function ImportPage() {
  return (
    <div className="space-y-5">
      <Link href="/watchlist" className="inline-flex min-h-11 items-center text-sm text-blue-700 dark:text-blue-400">
        ‹ ウォッチリスト
      </Link>
      <h1 className="text-2xl font-bold">CSVから一括登録</h1>
      <ImportForm />
    </div>
  );
}
