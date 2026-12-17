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
import { deleteHolding } from "@/app/(app)/portfolio/actions";

export function DeleteHoldingButton({ id, cardId, name }: { id: string; cardId: string; name: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <AlertDialog>
      <AlertDialogTrigger render={<Button variant="destructive" className="h-11 px-5" />}>削除</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>「{name}」の所有記録を削除しますか？</AlertDialogTitle>
          <AlertDialogDescription>
            削除すると元に戻せません。売ったときは削除せず、編集で「売却した」にすると確定損益として残ります。
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="h-11">やめる</AlertDialogCancel>
          <Button variant="destructive" className="h-11" disabled={pending} onClick={() => startTransition(() => deleteHolding(id, cardId))}>
            {pending ? "削除中…" : "削除する"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
