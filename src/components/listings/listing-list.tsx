"use client";

import { useState, useTransition } from "react";
import { ExternalLink } from "lucide-react";
import type { Listing } from "@/lib/listings/queries";
import { setListingExcluded } from "@/app/(app)/listings/actions";
import { CardThumb } from "@/components/cards/card-thumb";
import { formatMoney, SITE_LABELS } from "./site-label";

const STATUS_LABELS: Record<Listing["status"], string> = {
  active: "販売中",
  sold: "売り切れ",
  removed: "削除",
};

function ListingRow({ listing, cardId }: { listing: Listing; cardId: string }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const l = listing;
  const dim = l.is_excluded || l.status !== "active";

  return (
    <li className={"space-y-2 px-3 py-3 " + (dim ? "opacity-60" : "")}>
      <div className="flex gap-3">
        <CardThumb src={l.image_url} alt="" className="h-[62px] w-11" />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="rounded-full border px-2">{SITE_LABELS[l.site] ?? l.site}</span>
            <span
              className={
                "rounded-full px-2 " +
                (l.status === "active"
                  ? "bg-green-100 text-green-900 dark:bg-green-900/40 dark:text-green-200"
                  : "bg-muted text-muted-foreground")
              }
            >
              {STATUS_LABELS[l.status]}
            </span>
            {l.is_excluded && <span className="rounded-full border border-dashed px-2">別物に指定済み</span>}
          </div>
          <p className="line-clamp-2 text-sm">{l.title}</p>
          <p className="text-sm">
            <b className="text-base">{formatMoney(l.price, l.currency)}</b>
            <span className="text-muted-foreground">
              {" "}
              ＋送料 {formatMoney(l.shipping_cost, l.shipping_currency)}
              {l.import_charges !== null && <> ＋関税等 {formatMoney(l.import_charges, l.import_charges_currency)}</>}
            </span>
          </p>
          <p className="text-[11px] text-muted-foreground">
            初めて見つけた日 {new Date(l.first_seen_at).toLocaleDateString("ja-JP")}
          </p>
        </div>
      </div>
      <div className="flex gap-2">
        <a
          href={l.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-10 flex-1 items-center justify-center gap-1 rounded-lg border text-sm"
        >
          出品を見る <ExternalLink className="size-3.5" aria-hidden />
        </a>
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              const r = await setListingExcluded(l.id, cardId, !l.is_excluded);
              setError(r.ok ? null : r.message);
            })
          }
          className="h-10 flex-1 rounded-lg border text-sm"
        >
          {pending ? "変更中…" : l.is_excluded ? "別物の指定を外す" : "これは別物"}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </li>
  );
}

export function ListingList({ listings, cardId }: { listings: Listing[]; cardId: string }) {
  const [showEnded, setShowEnded] = useState(false);
  const active = listings.filter((l) => l.status === "active");
  const ended = listings.filter((l) => l.status !== "active");

  return (
    <div className="space-y-3">
      {active.length === 0 ? (
        <p className="rounded-2xl border border-dashed p-4 text-sm text-muted-foreground">
          いま販売中の出品は見つかっていません。
        </p>
      ) : (
        <ul className="divide-y overflow-hidden rounded-2xl border">
          {active.map((l) => (
            <ListingRow key={l.id} listing={l} cardId={cardId} />
          ))}
        </ul>
      )}
      {listings.length > 0 && (
        <p className="text-xs text-muted-foreground">
          「これは別物」：このカードと違う出品（別のカード・別のグレードなど）なら押してください。相場の計算と通知から外します。
        </p>
      )}
      {ended.length > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setShowEnded((v) => !v)}
            aria-expanded={showEnded}
            className="min-h-11 text-sm text-blue-700 dark:text-blue-400"
          >
            {showEnded ? "終了した出品を隠す" : `終了した出品（売り切れ・削除）${ended.length}件を見る`}
          </button>
          {showEnded && (
            <ul className="divide-y overflow-hidden rounded-2xl border">
              {ended.map((l) => (
                <ListingRow key={l.id} listing={l} cardId={cardId} />
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
