/**
 * お得な出品を LINE で知らせる（1回の実行で最大1通・カルーセルにまとめる）。各取得 → record:daily のあとに動かす。
 *   npm run notify            … 条件を満たせば送る
 *   npm run notify -- --dry-run … 送らずに、送る予定の内容だけ表示
 * 必要な環境変数: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY, LINE_CHANNEL_ACCESS_TOKEN
 * 任意: APP_URL（通知のリンク先。既定は本番URL）, LINE_TO_USER_ID（Webhook で登録していない場合の送り先）
 */
import { runNotifyForUser, type NotifyCard } from "../src/lib/notify/run";
import { createDb } from "./lib/common";

const DRY_RUN = process.argv.includes("--dry-run");
const APP_URL = process.env.APP_URL || "https://onepiece-card-watch.vercel.app";

async function main() {
  const db = createDb();
  const { data: cards, error } = await db.from("cards")
    .select("id, user_id, game_id, name, card_number, variant, image_url, alert_threshold_pct").eq("is_active", true);
  if (error) throw new Error(`カードを読めませんでした: ${error.message}`);
  const owners = new Map<string, NotifyCard[]>();
  for (const c of (cards ?? []) as NotifyCard[]) owners.set(`${c.user_id}|${c.game_id}`, [...(owners.get(`${c.user_id}|${c.game_id}`) ?? []), c]);
  for (const [k, list] of owners) {
    const [userId, gameId] = k.split("|");
    try {
      await runNotifyForUser(db, userId, gameId, list, { dryRun: DRY_RUN, token: process.env.LINE_CHANNEL_ACCESS_TOKEN, appUrl: APP_URL });
    } catch (e) {
      console.error(e instanceof Error ? e.message : e);
      process.exitCode = 1;
    }
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
