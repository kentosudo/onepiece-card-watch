"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import type { CardFormState } from "@/app/(app)/cards/actions";
import type { Card } from "@/lib/cards/schema";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type Action = (prev: CardFormState, formData: FormData) => Promise<CardFormState>;

const initialState: CardFormState = { errors: {}, message: null };

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="text-sm text-destructive">
      {message}
    </p>
  );
}

function Hint({ children }: { children: React.ReactNode }) {
  return <p className="text-xs text-muted-foreground">{children}</p>;
}

export function CardForm({
  action,
  card,
  submitLabel,
  cancelHref,
}: {
  action: Action;
  card?: Card;
  submitLabel: string;
  cancelHref: string;
}) {
  const [state, formAction, pending] = useActionState(action, initialState);
  const [showDetail, setShowDetail] = useState(
    Boolean(card && (card.variant !== "コミックパラレル" || card.search_keywords.length || card.exclude_keywords.length || card.alert_threshold_pct)),
  );
  const e = state.errors;

  return (
    <form action={formAction} className="space-y-5">
      <div className="space-y-2">
        <Label htmlFor="card_number">カード番号（必須）</Label>
        <Input
          id="card_number"
          name="card_number"
          defaultValue={card?.card_number}
          placeholder="例: OP05-119"
          autoCapitalize="characters"
          autoComplete="off"
          required
          aria-invalid={Boolean(e.card_number)}
          className="h-12 text-base"
        />
        <FieldError message={e.card_number} />
      </div>

      <div className="space-y-2">
        <Label htmlFor="name">カード名（必須）</Label>
        <Input
          id="name"
          name="name"
          defaultValue={card?.name}
          placeholder="例: モンキー・D・ルフィ"
          required
          aria-invalid={Boolean(e.name)}
          className="h-12 text-base"
        />
        <FieldError message={e.name} />
      </div>

      <div className="space-y-2">
        <Label htmlFor="set_name">収録弾</Label>
        <Input
          id="set_name"
          name="set_name"
          defaultValue={card?.set_name ?? ""}
          placeholder="例: 新時代の主役 [OP-05]"
          className="h-12 text-base"
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="image_url">画像URL</Label>
        <Input
          id="image_url"
          name="image_url"
          type="url"
          inputMode="url"
          defaultValue={card?.image_url ?? ""}
          placeholder="https://..."
          aria-invalid={Boolean(e.image_url)}
          className="h-12 text-base"
        />
        <Hint>カードの画像のアドレス。空でも登録できます。</Hint>
        <FieldError message={e.image_url} />
      </div>

      <div className="space-y-2">
        <Label htmlFor="memo">メモ</Label>
        <Textarea id="memo" name="memo" defaultValue={card?.memo ?? ""} rows={3} className="text-base" />
      </div>

      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input
          type="checkbox"
          name="needs_review"
          defaultChecked={card?.needs_review ?? false}
          className="size-5 accent-amber-600"
        />
        「要確認」の印を付ける（情報があいまいなとき）
      </label>

      {card && (
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input type="hidden" name="is_active" value="off" />
          <input
            type="checkbox"
            name="is_active"
            defaultChecked={card.is_active}
            className="size-5 accent-blue-700"
          />
          このカードを監視する
        </label>
      )}

      <div className="rounded-xl border">
        <button
          type="button"
          onClick={() => setShowDetail((v) => !v)}
          aria-expanded={showDetail}
          className="flex min-h-12 w-full items-center justify-between px-4 text-sm font-medium"
        >
          詳しい設定（キーワード・通知の閾値）
          <span aria-hidden>{showDetail ? "▲" : "▼"}</span>
        </button>
        <div className={showDetail ? "space-y-5 border-t p-4" : "hidden"}>
          <div className="space-y-2">
            <Label htmlFor="variant">バージョン</Label>
            <Input
              id="variant"
              name="variant"
              defaultValue={card?.variant ?? ""}
              placeholder="空ならコミックパラレル"
              className="h-12 text-base"
            />
            <Hint>同じカード番号で別のパラレル（例: レッドスーパーパラレル）を監視したいときに入力します。</Hint>
          </div>
          <div className="space-y-2">
            <Label htmlFor="search_keywords">検索キーワード</Label>
            <Input
              id="search_keywords"
              name="search_keywords"
              defaultValue={card?.search_keywords.join("、") ?? ""}
              placeholder="例: ギア5、ニカ"
              className="h-12 text-base"
            />
            <Hint>
              出品タイトルがこのカードかどうかを見分けるための追加の言葉。「、」で区切って複数書けます。カード番号・PSA10・コミパラの言い換えは自動で使うので、書かなくて大丈夫です。
            </Hint>
          </div>
          <div className="space-y-2">
            <Label htmlFor="exclude_keywords">除外キーワード</Label>
            <Input
              id="exclude_keywords"
              name="exclude_keywords"
              defaultValue={card?.exclude_keywords.join("、") ?? ""}
              placeholder="例: パラレルなし、通常版"
              className="h-12 text-base"
            />
            <Hint>
              この言葉が入った出品は対象外にします。PSA9・BGS・未鑑定・まとめ売りなど共通の除外は全体設定で行います。
            </Hint>
          </div>
          <div className="space-y-2">
            <Label htmlFor="alert_threshold_pct">お得判定の閾値（%）</Label>
            <Input
              id="alert_threshold_pct"
              name="alert_threshold_pct"
              type="number"
              inputMode="decimal"
              min={1}
              max={99}
              step={1}
              defaultValue={card?.alert_threshold_pct ?? ""}
              placeholder="空なら全体設定（設定画面の値）"
              aria-invalid={Boolean(e.alert_threshold_pct)}
              className="h-12 text-base"
            />
            <Hint>基準相場より何%以上安い出品をお知らせするか。カード詳細画面のスライダーでも変えられるようになります。</Hint>
            <FieldError message={e.alert_threshold_pct} />
          </div>
        </div>
      </div>

      {state.message && (
        <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {state.message}
        </p>
      )}

      <div className="flex gap-3">
        <Button type="submit" disabled={pending} className="h-12 flex-1 text-base font-bold">
          {pending ? "保存中…" : submitLabel}
        </Button>
        <Link href={cancelHref} className={buttonVariants({ variant: "outline", className: "h-12 px-5 text-base" })}>
          やめる
        </Link>
      </div>
    </form>
  );
}
