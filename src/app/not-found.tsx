import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="mx-auto w-full max-w-md space-y-4 p-6">
      <h1 className="text-lg font-bold">ページが見つかりません</h1>
      <p className="text-sm text-muted-foreground">削除されたカードや記録を開こうとした可能性があります。</p>
      <Link href="/" className={buttonVariants({ className: "h-11 px-5" })}>
        ホームへ戻る
      </Link>
    </main>
  );
}
