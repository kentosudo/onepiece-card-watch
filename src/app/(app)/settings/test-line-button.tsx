"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { sendTestLine } from "./line-actions";

export function TestLineButton() {
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  return (
    <div className="space-y-1">
      <Button
        type="button"
        variant="outline"
        disabled={pending}
        className="h-11 px-5"
        onClick={() => startTransition(async () => setResult(await sendTestLine()))}
      >
        {pending ? "送信中…" : "テスト通知を送る（1通使います）"}
      </Button>
      {result && (
        <p role="status" className={"text-sm " + (result.ok ? "text-green-700 dark:text-green-400" : "text-destructive")}>
          {result.message}
        </p>
      )}
    </div>
  );
}
