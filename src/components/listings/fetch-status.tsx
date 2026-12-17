import { AlertTriangle, CheckCircle2, Clock } from "lucide-react";
import { latestFetchRuns, type FetchRun } from "@/lib/listings/queries";
import { SITE_LABELS } from "./site-label";

const SITES = ["ebay", "mercari", "snkrdunk"] as const;

function timeAgo(iso: string): string {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return "たった今";
  if (min < 60) return `${min}分前`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h}時間前`;
  return `${Math.round(h / 24)}日前`;
}

function SiteStatus({ site, run }: { site: string; run: FetchRun | undefined }) {
  const label = SITE_LABELS[site] ?? site;
  if (!run) {
    return (
      <li className="flex items-center gap-2 text-muted-foreground">
        <Clock className="size-4 shrink-0" aria-hidden />
        <span>{label}: まだ取得していません</span>
      </li>
    );
  }
  const failed = run.status === "error" || run.status === "blocked";
  return (
    <li className={"flex items-start gap-2 " + (failed ? "text-destructive" : "")}>
      {failed ? (
        <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
      ) : (
        <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-green-700 dark:text-green-400" aria-hidden />
      )}
      <span>
        {label}: {failed ? "取得エラー" : run.status === "running" ? "取得中" : "取得OK"}（{timeAgo(run.started_at)}）
        {failed && run.message && <span className="block text-xs">{run.message.slice(0, 120)}</span>}
      </span>
    </li>
  );
}

/** サイトごとの最終取得とエラーの有無 */
export async function FetchStatus() {
  const runs = await latestFetchRuns();
  return (
    <ul className="space-y-1 rounded-2xl border p-3 text-sm" aria-label="価格の取得状況">
      {SITES.map((s) => (
        <SiteStatus key={s} site={s} run={runs.find((r) => r.site === s)} />
      ))}
    </ul>
  );
}
