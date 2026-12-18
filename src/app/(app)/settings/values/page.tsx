import { Suspense } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Skeleton } from "@/components/ui/skeleton";
import { SettingEditor, type SettingRow } from "./setting-editor";

// 設定ごとの見出し（並び順もこの順）
const TITLES: Record<string, string> = {
  "deal.rules": "お得判定のルール",
  "notify.line": "LINE 通知",
  "cost.ebay": "eBay で買うときの費用",
  "cost.import_tax": "輸入の関税・消費税（見積もり）",
  "cost.snkrdunk": "スニダンで買うときの費用",
  "cost.mercari": "メルカリで買うときの費用",
  "sell.default_site": "手取りの見込みに使う売却先",
  "sell.snkrdunk": "スニダンで売るときの費用",
  "sell.mercari": "メルカリで売るときの費用",
  "match.exclude_keywords": "除外キーワード（全カード共通）",
  "match.variant_aliases": "バージョンの言い換え",
  "match.variant_priority": "バージョンの優先順",
  "ebay.search": "eBay の検索条件",
  "mercari.search": "メルカリの取得条件",
  "snkrdunk.mail": "スニダンのお知らせメール",
  "snkrdunk.sales": "スニダンの販売履歴の読み取り（スクショ・貼り付け）",
  "fx.source": "為替レートの取得先",
  "notify.line_user_id": "LINE 通知の送り先（自動で登録）",
};

// 入力欄の名前（英語のキーを日本語に）
const LABELS: Record<string, string> = {
  default_threshold_pct: "お得とみなす値下がり率（%）",
  great_multiplier: "「かなりお得」はその何倍以上か",
  market_days: "相場に使う日数",
  min_days: "判定に必要な最低日数",
  level_days: "相場の位置を見る期間（日）",
  change_days: "変化を比べる日数",
  market_mode: "相場の決め方（sold_lowest = 売れた価格の最安値 / lowest_now = 3サイトの今の最安値 / median = 日次最安値の中央値）",
  sold_days: "売れた価格を見る日数",
  model: "読み取りに使う AI（Gemini）のモデル名",
  fallback_models: "混み合っているときに使う予備のモデル",
  condition_keyword: "記録する状態（例 PSA10）",
  notify_on_fallback: "売れた記録がないカード（今の最安値で代用中）も LINE で知らせる",
  notify_max_age_minutes: "この分数より古いメールの出品は通知しない",
  sold_enabled: "売り切れ（売れた価格）も読む",
  card_fx_fee_pct: "カードの海外利用手数料（%）",
  default_shipping_usd: "送料が不明なときの目安（USD・空欄なら計算しない）",
  taxable_ratio: "課税価格にする割合（0〜1）",
  exempt_limit_jpy: "免税になる課税価格の上限（円）",
  duty_pct: "関税率（%）",
  consumption_tax_pct: "消費税率（%）",
  handling_fee_jpy: "通関料など（円）",
  payment_fee_jpy: "支払手数料（円）",
  default_shipping_jpy: "送料が別のときの目安（円）",
  buyer_fee_pct: "購入手数料（%）",
  shipping_jpy: "配送料（円）",
  fee_pct: "販売手数料（%）",
  payout_fee_jpy: "振込手数料（円）",
  payout_fee_jpy_under_30000: "振込手数料・3万円未満（円）",
  payout_fee_jpy_30000_or_more: "振込手数料・3万円以上（円）",
  marketplace: "マーケットプレイス",
  delivery_country: "配送先の国",
  page_size: "1ページの件数",
  max_pages: "最大ページ数",
  query_template: "検索語のひな形",
  sort: "並べ替え（price = 価格）",
  order: "順番（desc = 高い順 / asc = 安い順）",
  wait_seconds: "リクエストの間隔（秒・5以上）",
  rotation_hours: "各カードを見る間隔（時間）",
  max_items: "1回に読む最大件数",
  price_min_jpy: "これより安い出品は検索しない（円）",
  usd_markup_pct: "海外表示（US$）の割高分を差し引く（%）",
  active_days: "メールの出品を販売中とみなす日数",
  token_sha256: "合言葉（変換した値・変更しない）",
  enabled: "オンにする（true / false）",
  quiet_start_hour: "通知しない時間の開始（時）",
  quiet_end_hour: "通知しない時間の終わり（時）",
  daily_message_cap: "1日に送る上限（通）",
  monthly_message_limit: "1か月に送る上限（通）",
  max_items_per_message: "1通にのせる出品の上限（件・最大12）",
  renotify_drop_pct: "同じ出品を再通知する値下がり（%）",
  alert_cooldown_hours: "同じエラー通知の間隔（時間）",
  provider: "提供元",
  url: "URL",
};

async function SettingsList() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("settings")
    .select("key, value, description, source_url, needs_review, updated_at");
  const rows = ((data ?? []) as SettingRow[]).sort((a, b) => {
    const order = Object.keys(TITLES);
    const ia = order.indexOf(a.key);
    const ib = order.indexOf(b.key);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
  const reviewCount = rows.filter((r) => r.needs_review).length;

  return (
    <div className="space-y-3">
      {reviewCount > 0 && (
        <p className="rounded-2xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-900/30 dark:text-amber-100">
          「要確認」が{reviewCount}件あります。根拠のページで今の手数料などを確かめ、合っていれば「確認した」にチェックして保存してください。
        </p>
      )}
      {rows.map((r) => (
        <details key={r.key} className="group rounded-2xl border">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 px-4 py-3">
            <span className="font-medium">{TITLES[r.key] ?? r.key}</span>
            <span className="flex items-center gap-2">
              {r.needs_review && (
                <span className="shrink-0 whitespace-nowrap rounded-full bg-amber-100 px-2 text-[11px] text-amber-900 dark:bg-amber-900/40 dark:text-amber-200">
                  要確認
                </span>
              )}
              <span className="text-muted-foreground transition group-open:rotate-90" aria-hidden>
                ›
              </span>
            </span>
          </summary>
          <div className="border-t px-4 py-3">
            <SettingEditor row={r} labels={LABELS} />
          </div>
        </details>
      ))}
    </div>
  );
}

export default function SettingValuesPage() {
  return (
    <div className="space-y-4">
      <Link href="/settings" className="inline-flex min-h-11 items-center text-sm text-blue-700 dark:text-blue-400">
        ‹ 設定
      </Link>
      <h1 className="text-2xl font-bold">手数料・判定の設定</h1>
      <Suspense
        fallback={
          <div className="space-y-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full rounded-2xl" />
            ))}
          </div>
        }
      >
        <SettingsList />
      </Suspense>
    </div>
  );
}
