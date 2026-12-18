# ワンピカード相場ウォッチ — プロジェクトルール

ワンピースカードの「コミックパラレル × PSA10 × 日本語版」について、eBay・メルカリ・スニダンの出品を自動で集め、
相場より安い出品をLINEで知らせ、所有カードの損益を管理する個人用Webアプリ。
利用者は Kento（プログラミングほぼ未経験）1人。最重要は使いやすさ（スマホ縦画面優先・日本語UI）。

新しい会話では、まず `docs/progress.md` を読んで続きから再開する。

## 技術構成（変更するときは理由を説明して Kento の了承を取る）
- 画面: Next.js（App Router）+ TypeScript + Tailwind CSS + shadcn/ui、Vercel（Hobby・無料）
- DB・認証: Supabase（PostgreSQL / Supabase Auth メールリンク / Row Level Security）
- 定期取得: GitHub Actions の schedule（cron）で Node.js/TypeScript スクリプト。Vercel cron は使わない
- ブラウザ自動操作: Playwright（GitHub Actions 上）
- グラフ: Recharts
- 通知: LINE Messaging API のプッシュ（LINE Notify は終了済み）
- 為替: Frankfurter など無料API、1日1回DB保存
- 画像・文字の読み取り: Google Gemini API の無料枠（2026-12-18 Kento 了承。無料枠では送った内容が Google の改善に使われる）。キーは GEMINI_API_KEY

## 確定済みの方針（2026-12-18）
- 対象は日本語版のみ。英語版（English / EN 等）はタイトルで除外
- 監視は30枚以上を想定 → GitHub リポジトリは Public（Actions 無料無制限のため）。秘密情報は Secrets
- eBay: eBay.com（US）のみ／日本へ発送可のみ／即決（FIXED_PRICE）のみ。Browse API（Client Credentials）
- メルカリ・スニダン: ログインしない・各カード3時間に1回程度・リクエスト間5秒以上・CAPTCHA回避やIP偽装はしない・
  ブロック検知で停止してログとLINE通知。サイトごとのアダプターに分離。フェーズ6冒頭で1件だけ取得テスト
- 相場 = メルカリで直近30日に売れた価格の最安値（2026-12-18 Kento の指定）。売れた記録がないカードは「3サイトの今の最安値（判定する出品自身は除く）」で代用。
  設定 `deal.rules.market_mode`（sold_lowest / lowest_now / median）と `sold_days` で切り替え可。
  代用中のカードは LINE 通知しない（`deal.rules.notify_on_fallback`=false。Kento 選択）。スニダンはメールが60分より古い出品を通知しない
  eBay の売れた価格は限定公開 API（Marketplace Insights・要審査）、スニダンは規約で不可のため使っていない
- メルカリの売り切れ: `fetch:mercari` が販売中に続けて売り切れ検索（新しい順・ショップ商品も含む）を読み、listings に status=sold で保存。
  カード番号ごとの初回は売れた日が分からないので status_changed_at=null（相場に使わない）。初回の記録は設定 `mercari.sold_baseline`
- 手取り見込みのデフォルト売却先: スニダン
- URL: 無料の vercel.app
- ワイヤーフレーム承認済み: https://claude.ai/artifact/NARUZW9v9NEFuqR1RSk3nD
  （下部タブ4つ: ホーム / ウォッチ / ポートフォリオ / 設定。カード詳細はタップで開く）

## 構成と場所
- 本番URL: https://onepiece-card-watch.vercel.app （Vercel チーム「UPG Solutions LLC」・Hobby、main に push で自動デプロイ）
- GitHub: https://github.com/kentosudo/onepiece-card-watch （Public）
- Supabase: 組織「UPG Solutions LLC」/ プロジェクト `onepiece-card-watch`（ref: hbsfpciitwnzxodguolf、東京）
  - ログインは メール＋パスワード（メールリンクは無料プランの制約で不採用）。新規登録は無効、ユーザーはダッシュボードで作成
  - 新しい表は自動で RLS 有効＋Data API 公開
  - 表の変更は `supabase/migrations/` に SQL を置き、Supabase 管理画面の SQL Editor で実行して反映する
    （Supabase CLI はこのプロジェクトのアカウントで未ログイン）
- Next.js 16（`AGENTS.md` の注意どおり、書く前に `node_modules/next/dist/docs/` を確認する）
  - middleware ではなく `src/proxy.ts`（ログイン確認は `getClaims()`）
  - Cache Components 有効: cookies 等を読む部分は `<Suspense>` で囲む
- 主なフォルダ: `src/app/(app)/`＝ログイン後の画面、`src/app/login/`、`src/lib/supabase/`、`src/components/`
- 環境変数: `.env.example` 参照。ローカルは `.env.local`、本番は Vercel の Environment Variables
- ローカル起動: `npm run dev`（`.claude/launch.json` の next-dev）。テスト: `npm test`（vitest）
- サーバー側で Supabase を使うときは `src/lib/supabase/server.ts` の `createClient()`（中で `io()` を呼んでいる）
- 監視カードの下書き: `data/comipara_draft.csv`（CSV一括登録で取り込める形）
- 取得スクリプト: `scripts/`（例 `npm run fetch:ebay`）。Supabase へは secret キーで書き込むため、user_id を必ず明示する
- 判定の言い換え・除外キーワード・検索条件・手数料・お得判定のルールは `settings` テーブル（キー例 `match.exclude_keywords`, `cost.ebay`, `deal.rules`）。
  画面の「設定 → 手数料・判定の設定」で変更できる。計算は `src/lib/pricing/`（数値はコードに持たず設定から読む）
- 取得の順番: 各サイトの取得 → `npm run record:daily`（日次価格の記録）→ `npm run notify`（LINE 通知）。為替は `npm run fetch:fx` を1日1回
- メルカリ: `npm run fetch:mercari`（Playwright・ログインなし・5秒以上・3時間で1周）。海外からは US$ 表示 → 為替で円に戻す（所在地は偽らない）
- スニダン: 利用規約でスクレイピング禁止のためサイトには一切アクセスしない。Gmail の「お気に入りが出品/値下げされました」メールを
  Google Apps Script（`tools/snkrdunk-gmail.gs`、合言葉入りの実物は `private/`＝Git対象外）が10分ごとに `/api/snkrdunk/mail` へ送る。
  金額はメールの数字だけ使う（リンク先は開かない）。取り込み時にカード名をスニダンの正式名称（「…[番号]」まで）にそろえる
- スニダンの販売履歴: Kento が自分で開いた画面のスクショを公式LINEに送る（Webhook が画像を受けて記録）か、カード詳細の「販売履歴を貼り付けて記録」に文字を貼る。
  Gemini で PSA10 の売れた日・金額を読み、listings に site=snkrdunk・status=sold・external_id=`sale-日付-金額-n` で保存（相場の「売れた価格」に入る）。
  処理は `src/lib/sales/`、設定は `snkrdunk.sales`（model・condition_keyword）。画像は通知の送り先に登録した LINE からだけ受け付ける
  同名カードが複数なら LINE のボタンで選ぶ → そのスクショを Storage `sales-refs` に見本保存 → 次回から見本と見比べて自動判別
- カード画像がないときは、そのカードの出品写真（最安値の出品を優先）を表示（`src/lib/listings/image.ts`）
- PSA の公式サイトは自動アクセスを拒否（403）。PSA 画像を使うなら公式 Public API（要トークン・鑑定番号が必要）を Kento の了承後に検討
- 画面の色は localStorage `theme`（layout.tsx の next/script と `src/components/theme-switcher.tsx`）
- `.next` に「 2」付きの重複ファイル（iCloud 同期）ができて tsc が壊れたら `find .next -name "* 2*" -prune -exec rm -rf {} +`
- Vercel の再デプロイは画面だと本人確認コードが要る → 空コミットを push する
- ポートフォリオ: 表 holdings / portfolio_snapshots、計算は `src/lib/portfolio/`（売却手数料は設定 sell.*）
- 定期実行: `.github/workflows/hourly.yml`・`daily.yml`（秘密情報は GitHub Secrets。手動実行は `gh workflow run`）
- LINE Webhook: `/api/line/webhook`（署名検証・ログイン不要）。ログイン不要の処理で DB を使うときは `src/lib/supabase/admin.ts`
- テスト用データを DB に入れるときは external_id を `TEST-` で始め、確認後に必ず消す

## アカウント（ID・パスワードはここに書かない）
- GitHub: ユーザー名 `kentosudo`（gh CLI ログイン済み）
- Vercel・Supabase: 既存アカウント（GitHub連携済み）
- LINE Developers: 既存の開発者アカウント（プロバイダー4つ既存。どれを使うかはフェーズ5で確認）
- eBay Developers: ユーザー名 `kentosudo` で登録申請済み（無料枠 5,000 calls/日）

## 絶対ルール
- APIキー・トークンは `.env.local` / Vercel / GitHub Secrets にのみ置く。コードやGitに入れない
- 手数料・税率・送料などの数値はコードに直書きせず「設定値」としてDBに持つ。初期値には根拠URLと「要確認」を付ける
- 主要テーブルに `user_id` と `game_id` を持たせ、RLSで本人のデータのみ見えるようにする
- 「コミパラ」「PSA10」などの条件はカードの属性・検索条件として持つ（コード固定しない）
- 計算ロジック（実質支払額・基準相場・お得判定・損益）は関数にまとめユニットテストを書く
- LINE Webhook は署名検証する
- 将来機能は `docs/roadmap.md` にメモだけ（実装しない）

## Kento への進め方
- 1回の作業は1フェーズまで。終わりに「できたこと」「どこを開いて何を確認するか」を箇条書きで伝え「OK」を待つ
- 質問・確認はチャット本文に並べず、選択式のポップアップ（AskUserQuestion）で出す
- Kento の操作が必要な作業は、押す場所まで番号付きで、1回5〜7手順まで
- ターミナルのコマンドは、何をするかを1行で説明してから実行する
- 専門用語は初出で一言説明。エラーは原因を平易に説明してから直す。同じエラーで3回失敗したら止めて別案を出す
- 外部サービスの仕様・料金・無料枠は、使う前に公式ドキュメントで最新を確認する
- フェーズごとに本ファイルと `docs/progress.md` を更新し、git commit → GitHub に push
