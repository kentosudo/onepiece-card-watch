"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";

/** 画面の表示中に問題が起きたとき */
export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  const digest = error instanceof Error && "digest" in error ? String((error as Error & { digest?: string }).digest ?? "") : "";
  return (
    <div role="alert" className="space-y-4 rounded-2xl border p-5">
      <h1 className="text-lg font-bold">うまく表示できませんでした</h1>
      <p className="text-sm text-muted-foreground">
        通信が不安定か、データの読み込みで問題が起きました。もう一度試しても直らないときは、少し時間をおいて開き直してください。
      </p>
      {digest && <p className="text-xs text-muted-foreground">問い合わせ用の番号: {digest}</p>}
      <Button className="h-11 px-5" onClick={() => retry()}>
        もう一度読み込む
      </Button>
    </div>
  );
}
