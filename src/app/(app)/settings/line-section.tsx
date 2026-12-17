import { createClient } from "@/lib/supabase/server";
import { jstDayAndMonthStart, notifySettingsSchema } from "@/lib/notify/select";
import { TestLineButton } from "./test-line-button";

const KIND_LABELS: Record<string, string> = { deal: "お得通知", alert: "エラー通知", test: "テスト" };
const STATUS_LABELS: Record<string, string> = { sent: "送信", failed: "失敗", skipped: "見送り" };

/** 設定画面の「LINE 通知」: つながっているか・今月の通数・最近の送信 */
export async function LineSection() {
  const supabase = await createClient();
  const { monthStart } = jstDayAndMonthStart(new Date());
  const [settingsRes, recentRes, monthRes] = await Promise.all([
    supabase.from("settings").select("key, value").in("key", ["notify.line", "notify.line_user_id"]),
    supabase.from("line_messages").select("id, kind, status, item_count, summary, sent_at").order("sent_at", { ascending: false }).limit(5),
    supabase.from("line_messages").select("id", { count: "exact", head: true }).eq("status", "sent").gte("sent_at", monthStart.toISOString()),
  ]);
  const map = new Map((settingsRes.data ?? []).map((r) => [r.key, r.value]));
  const notify = notifySettingsSchema.safeParse(map.get("notify.line"));
  const hasRecipient = typeof map.get("notify.line_user_id") === "string";
  const hasToken = Boolean(process.env.LINE_CHANNEL_ACCESS_TOKEN);
  const ready = hasToken && hasRecipient;
  const sent = monthRes.count ?? 0;

  return (
    <section className="space-y-3 rounded-2xl border p-4">
      <div className="flex items-center justify-between">
        <h2 className="font-bold">LINE 通知</h2>
        <span
          className={
            "rounded-full px-2 text-xs " +
            (ready
              ? "bg-green-100 text-green-900 dark:bg-green-900/40 dark:text-green-200"
              : "bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200")
          }
        >
          {ready ? "つながっています" : "まだつながっていません"}
        </span>
      </div>

      <ul className="space-y-1 text-sm">
        <li>{hasToken ? "✓" : "・"} LINE のアクセストークン {hasToken ? "設定済み" : "未設定"}</li>
        <li>{hasRecipient ? "✓" : "・"} 送り先（あなたの LINE） {hasRecipient ? "登録済み" : "未登録（公式アカウントを友だち追加すると登録されます）"}</li>
        {notify.success && (
          <>
            <li>
              今月の送信 {sent} / {notify.data.monthly_message_limit} 通（無料プランは月200通）
            </li>
            <li>
              {notify.data.enabled ? "通知オン" : "通知オフ"}・{notify.data.quiet_start_hour}時〜{notify.data.quiet_end_hour}時は送らない・1日{notify.data.daily_message_cap}通まで
            </li>
          </>
        )}
      </ul>

      {ready && <TestLineButton />}

      {(recentRes.data ?? []).length > 0 && (
        <div className="space-y-1">
          <p className="text-xs text-muted-foreground">最近の送信</p>
          <ul className="divide-y rounded-xl border text-xs">
            {(recentRes.data ?? []).map((m) => (
              <li key={m.id} className="flex gap-2 px-3 py-2">
                <span className="shrink-0 text-muted-foreground">
                  {new Date(m.sent_at).toLocaleString("ja-JP", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                </span>
                <span className="shrink-0">
                  {KIND_LABELS[m.kind] ?? m.kind}・{STATUS_LABELS[m.status] ?? m.status}
                </span>
                <span className="truncate text-muted-foreground">{m.summary}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="text-xs text-muted-foreground">時間帯・上限などは「手数料・判定の設定」の「LINE 通知」で変えられます。</p>
    </section>
  );
}
