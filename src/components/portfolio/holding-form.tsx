"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import type { HoldingFormState } from "@/app/(app)/portfolio/actions";
import type { HoldingRow } from "@/lib/portfolio/queries";
import { SELL_SITE_LABELS } from "@/lib/portfolio/calc";
import { PURCHASE_SITES, SELL_SITES } from "@/lib/portfolio/schema";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type Action = (prev: HoldingFormState, formData: FormData) => Promise<HoldingFormState>;
type CardOption = { id: string; label: string };

const initialState: HoldingFormState = { errors: {}, message: null };
const selectClass = "h-12 w-full rounded-lg border bg-background px-3 text-base";

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="text-sm text-destructive">
      {message}
    </p>
  );
}

export function HoldingForm({
  action,
  cards,
  holding,
  defaultCardId,
  today,
  submitLabel,
}: {
  action: Action;
  cards: CardOption[];
  holding?: HoldingRow;
  defaultCardId?: string;
  today: string;
  submitLabel: string;
}) {
  const [state, formAction, pending] = useActionState(action, initialState);
  const [sold, setSold] = useState(holding?.status === "sold");
  const e = state.errors;

  return (
    <form action={formAction} className="space-y-5">
      <div className="space-y-2">
        <Label htmlFor="card_id">カード（必須）</Label>
        <select id="card_id" name="card_id" defaultValue={holding?.card_id ?? defaultCardId ?? ""} required className={selectClass} aria-invalid={Boolean(e.card_id)}>
          <option value="" disabled>
            選んでください
          </option>
          {cards.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
        <p className="text-xs text-muted-foreground">ウォッチリストに登録したカードから選びます。ないときは先にカードを追加してください。</p>
        <FieldError message={e.card_id} />
      </div>

      <div className="grid grid-cols-3 gap-3">
        <div className="col-span-2 space-y-2">
          <Label htmlFor="purchase_price_jpy">取得額・1枚（必須）</Label>
          <Input
            id="purchase_price_jpy"
            name="purchase_price_jpy"
            inputMode="numeric"
            defaultValue={holding?.purchase_price_jpy ?? ""}
            placeholder="例: 850000"
            required
            aria-invalid={Boolean(e.purchase_price_jpy)}
            className="h-12 text-base"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="quantity">枚数</Label>
          <Input id="quantity" name="quantity" type="number" min={1} inputMode="numeric" defaultValue={holding?.quantity ?? 1} className="h-12 text-base" />
        </div>
      </div>
      <p className="-mt-3 text-xs text-muted-foreground">送料・手数料・関税も含めて、実際に払った金額（円）。</p>
      <FieldError message={e.purchase_price_jpy ?? e.quantity} />

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2">
          <Label htmlFor="purchase_date">買った日</Label>
          <Input id="purchase_date" name="purchase_date" type="date" defaultValue={holding?.purchase_date ?? today} className="h-12 text-base" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="purchase_site">買った場所</Label>
          <select id="purchase_site" name="purchase_site" defaultValue={holding?.purchase_site ?? ""} className={selectClass}>
            <option value="">—</option>
            {PURCHASE_SITES.map((s) => (
              <option key={s} value={s}>
                {SELL_SITE_LABELS[s]}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="cert_number">PSA の鑑定番号</Label>
        <Input id="cert_number" name="cert_number" inputMode="numeric" defaultValue={holding?.cert_number ?? ""} placeholder="ケースのラベルの番号" className="h-12 text-base" />
        <FieldError message={e.cert_number} />
      </div>

      <div className="space-y-2">
        <Label htmlFor="memo">メモ</Label>
        <Textarea id="memo" name="memo" defaultValue={holding?.memo ?? ""} rows={2} className="text-base" />
      </div>

      {holding && (
        <div className="space-y-4 rounded-xl border p-4">
          <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
            <input type="checkbox" name="status" value="sold" checked={sold} onChange={(ev) => setSold(ev.target.checked)} className="size-5" />
            売却した
          </label>
          {sold && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label htmlFor="sold_price_jpy">売値・1枚（必須）</Label>
                  <Input id="sold_price_jpy" name="sold_price_jpy" inputMode="numeric" defaultValue={holding.sold_price_jpy ?? ""} aria-invalid={Boolean(e.sold_price_jpy)} className="h-12 text-base" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="sold_date">売った日</Label>
                  <Input id="sold_date" name="sold_date" type="date" defaultValue={holding.sold_date ?? today} className="h-12 text-base" />
                </div>
              </div>
              <FieldError message={e.sold_price_jpy} />
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label htmlFor="sold_site">売った場所</Label>
                  <select id="sold_site" name="sold_site" defaultValue={holding.sold_site ?? "snkrdunk"} className={selectClass}>
                    {SELL_SITES.map((s) => (
                      <option key={s} value={s}>
                        {SELL_SITE_LABELS[s]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="sold_fees_jpy">手数料・1枚</Label>
                  <Input id="sold_fees_jpy" name="sold_fees_jpy" inputMode="numeric" defaultValue={holding.sold_fees_jpy ?? ""} placeholder="空なら自動で見積もり" className="h-12 text-base" />
                </div>
              </div>
              <p className="text-xs text-muted-foreground">手数料が空なら、売った場所の手数料の設定から見積もります（スニダン・メルカリのみ）。</p>
            </>
          )}
        </div>
      )}

      {state.message && (
        <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
          {state.message}
        </p>
      )}
      <div className="flex gap-3">
        <Button type="submit" disabled={pending} className="h-12 flex-1 text-base font-bold">
          {pending ? "保存中…" : submitLabel}
        </Button>
        <Link href="/portfolio" className={buttonVariants({ variant: "outline", className: "h-12 px-5 text-base" })}>
          キャンセル
        </Link>
      </div>
    </form>
  );
}
