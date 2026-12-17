"use client";

import { useTransition } from "react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { deleteCard } from "@/app/(app)/cards/actions";

export function DeleteCardButton({ id, name }: { id: string; name: string }) {
  const [pending, startTransition] = useTransition();

  return (
    <AlertDialog>
      <AlertDialogTrigger render={<Button variant="destructive" className="h-11 px-5" />}>
        削除
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>「{name}」を削除しますか？</AlertDialogTitle>
          <AlertDialogDescription>
            削除すると元に戻せません。一時的に監視を止めたいだけなら、編集画面で「このカードを監視する」のチェックを外してください。
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="h-11">やめる</AlertDialogCancel>
          <Button
            variant="destructive"
            className="h-11"
            disabled={pending}
            onClick={() => startTransition(() => deleteCard(id))}
          >
            {pending ? "削除中…" : "削除する"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
