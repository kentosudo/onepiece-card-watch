import { Suspense } from "react";
import Link from "next/link";
import { Download, LineChart, Plus } from "lucide-react";
import { loadPortfolio, type PortfolioRow } from "@/lib/portfolio/queries";
import { SELL_SITE_LABELS } from "@/lib/portfolio/calc";
import { formatYen } from "@/components/pricing/deal-badge";
import { CardThumb } from "@/components/cards/card-thumb";
import { EmptyState } from "@/components/empty-state";
import { ValueChart } from "@/components/portfolio/value-chart";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

/** 損益は色だけでなく「＋/−」と「利益/損失」の文字でも示す */
function Pnl({ value, pct, size = "base" }: { value: number | null; pct?: number | null; size?: "base" | "lg" }) {
  if (value === null) return <span className="text-muted-foreground">—</span>;
  const plus = value > 0;
  const zero = value === 0;
  const cls = zero ? "" : plus ? "text-green-700 dark:text-green-400" : "text-red-700 dark:text-red-400";
  return (
    <span className={`${cls} font-bold ${size === "lg" ? "text-2xl" : ""}`}>
      {zero ? "±" : plus ? "＋" : "−"}
      {formatYen(Math.abs(value))}
      {pct != null && <span className="ml-1 text-xs font-normal">（{plus ? "+" : zero ? "±" : "−"}{Math.abs(pct).toFixed(1)}%）</span>}
      <span className="sr-only">{zero ? "損益なし" : plus ? "利益" : "損失"}</span>
    </span>
  );
}

function HoldingItem({ row }: { row: PortfolioRow }) {
  const { holding: h, valuation: v } = row;
  const sold = h.status === "sold";
  return (
    <li>
      <Link href={`/portfolio/${h.id}/edit`} className="flex gap-3 py-3">
        <CardThumb src={h.card.image_url} alt={h.card.name} className="h-[62px] w-11" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{h.card.name}</p>
          <p className="truncate text-xs text-muted-foreground">
            {h.card.card_number}・{h.card.variant}
            {h.quantity > 1 && `・${h.quantity}枚`}
          </p>
          <p className="text-xs text-muted-foreground">
            取得 {formatYen(v.costJpy)}
            {sold ? `・売値 ${formatYen((h.sold_price_jpy ?? 0) * h.quantity)}（${SELL_SITE_LABELS[h.sold_site ?? ""] ?? "—"}）` : `・相場 ${formatYen(row.marketJpy)}`}
          </p>
        </div>
        <div className="shrink-0 text-right text-sm">
          <p className="text-[11px] text-muted-foreground">{sold ? "確定損益" : "含み損益"}</p>
          <Pnl value={v.pnlJpy} pct={v.pnlPct} />
          {!sold && v.pnlJpy === null && <p className="text-[11px] text-muted-foreground">相場待ち</p>}
        </div>
      </Link>
    </li>
  );
}

async function PortfolioContent() {
  const p = await loadPortfolio();
  if (p.rows.length === 0) {
    return (
      <EmptyState
        icon={<LineChart />}
        title="所有カードはまだありません"
        description="持っているカードを登録すると、相場から評価額と、売ったときの手取り見込み・損益を計算します。"
        action={
          <Link href="/portfolio/new" className={buttonVariants({ className: "mt-2 h-11 px-5 text-base" })}>
            所有カードを登録する
          </Link>
        }
      />
    );
  }
  const holding = p.rows.filter((r) => r.holding.status === "holding");
  const sold = p.rows.filter((r) => r.holding.status === "sold");
  const s = p.summary;
  const defaultSite = p.sell ? SELL_SITE_LABELS[p.sell["sell.default_site"]] : "—";

  return (
    <>
      {p.error && (
        <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
          {p.error}（設定 → 手数料・判定の設定 を確認してください）
        </p>
      )}
      <section className="space-y-3 rounded-2xl border p-4">
        <div>
          <p className="text-xs text-muted-foreground">含み損益（{defaultSite}で売った場合の手取り見込み − 取得額）</p>
          <Pnl value={s.valuedCount ? s.unrealizedPnlJpy : null} pct={s.valuedCostJpy ? (s.unrealizedPnlJpy / s.valuedCostJpy) * 100 : null} size="lg" />
        </div>
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div>
            <dt className="text-xs text-muted-foreground">評価額（相場）</dt>
            <dd className="font-bold">{formatYen(s.valuedCount ? s.valueJpy : null)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">手取り見込み</dt>
            <dd className="font-bold">{formatYen(s.valuedCount ? s.netJpy : null)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">取得額（所有中）</dt>
            <dd className="font-bold">{formatYen(s.costJpy)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">確定損益（売却済み）</dt>
            <dd>
              <Pnl value={s.soldCount ? s.realizedPnlJpy : null} />
            </dd>
          </div>
        </dl>
        {s.valuedCount < s.holdingCount && (
          <p className="text-xs text-muted-foreground">
            所有 {s.holdingCount}枚のうち {s.holdingCount - s.valuedCount}枚は相場がまだないため、評価額・含み損益に入っていません（相場は記録が3日分たまると出ます）。
          </p>
        )}
        <p className="text-xs text-muted-foreground">手数料などの数値は設定値（要確認）です。売却先は「手数料・判定の設定」で変えられます。</p>
      </section>

      <section className="space-y-2">
        <h2 className="font-bold">評価額の推移</h2>
        <ValueChart points={p.snapshots} />
      </section>

      <section>
        <h2 className="font-bold">所有中（{s.holdingCount}枚）</h2>
        {holding.length ? (
          <ul className="divide-y">{holding.map((r) => <HoldingItem key={r.holding.id} row={r} />)}</ul>
        ) : (
          <p className="py-3 text-sm text-muted-foreground">所有中のカードはありません</p>
        )}
      </section>

      {sold.length > 0 && (
        <section>
          <h2 className="font-bold">売却済み（{s.soldCount}枚）</h2>
          <ul className="divide-y">{sold.map((r) => <HoldingItem key={r.holding.id} row={r} />)}</ul>
        </section>
      )}

      <a href="/portfolio/export" download className={buttonVariants({ variant: "outline", className: "h-11 w-full gap-2 text-base" })}>
        <Download className="size-4" aria-hidden />
        CSVで書き出す
      </a>
    </>
  );
}

export default function PortfolioPage() {
  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">ポートフォリオ</h1>
        <Link href="/portfolio/new" className={buttonVariants({ className: "h-10 gap-1 px-3 text-sm font-bold" })}>
          <Plus className="size-4" aria-hidden />
          登録
        </Link>
      </header>
      <Suspense
        fallback={
          <div className="space-y-3">
            <Skeleton className="h-40 w-full rounded-2xl" />
            <Skeleton className="h-52 w-full" />
          </div>
        }
      >
        <PortfolioContent />
      </Suspense>
    </div>
  );
}
