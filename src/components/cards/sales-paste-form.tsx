"use client";

import { useActionState, useState } from "react";
import { ClipboardPaste } from "lucide-react";
import { recordSalesFromText, type SalesPasteState } from "@/app/(app)/cards/actions";
import { Button } from "@/components/ui/button";

/** スニダンの販売履歴を貼り付けて、売れた価格を記録する（スクショは公式LINEに送っても記録できる） */
export function SalesPasteForm({ cardId }: { cardId: string }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<SalesPasteState, FormData>(recordSalesFromText.bind(null, cardId), {
    ok: null,
    message: null,
  });
  if (!open) {
    return (
      <Button variant="outline" className="h-11 w-full text-base" onClick={() => setOpen(true)}>
        <ClipboardPaste className="mr-2 size-4" aria-hidden />
        スニダンの販売履歴を貼り付けて記録
      </Button>
    );
  }
  return (
    <form action={action} className="space-y-2 rounded-2xl border p-4">
      <label htmlFor="sales_text" className="text-sm font-bold">
        スニダンの販売履歴を貼り付け
      </label>
      <p className="text-xs text-muted-foreground">
        スニダンでこのカードの販売履歴を開き、一覧の文字をコピーして貼り付けてください。PSA10 の売れた日付と金額を読み取って記録します（AI が読み取ります）。スクショを公式LINEに送っても記録できます。
      </p>
      <textarea
        id="sales_text"
        name="sales_text"
        rows={6}
        required
        className="w-full rounded-md border bg-background p-2 text-sm"
        placeholder="ここに貼り付け"
      />
      {state.message && (
        <p role="status" className={`whitespace-pre-line text-sm ${state.ok ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"}`}>
          {state.ok ? "記録しました。" : ""}
          {state.message}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" disabled={pending} className="h-11 flex-1 text-base font-bold">
          {pending ? "読み取り中…" : "読み取って記録"}
        </Button>
        <Button type="button" variant="ghost" className="h-11" onClick={() => setOpen(false)}>
          閉じる
        </Button>
      </div>
    </form>
  );
}
