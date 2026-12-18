# 進捗

## 完了したフェーズ

### フェーズ0: 準備（2026-12-18）
- 要件の確認と開発計画（フェーズ0〜8）の承認
- Mac の開発環境を確認: Node.js v26.0.0 / npm 11.12.1 / Git 2.50.1 / Homebrew（すべて導入済み）
- アカウント: GitHub `kentosudo` 新規作成、Vercel・Supabase・LINE Developers は既存、eBay Developers `kentosudo` 登録申請
- 主要5画面のワイヤーフレーム作成・承認: https://claude.ai/artifact/NARUZW9v9NEFuqR1RSk3nD
- CLAUDE.md / docs/progress.md / .gitignore 作成

### フェーズ1: 土台（2026-12-18）
- gh CLI 導入・ログイン、GitHub に Public リポジトリ作成・push
- Next.js 16.5 + TypeScript + Tailwind CSS 4 + shadcn/ui（base-nova）
- Supabase プロジェクト作成（東京）、新規登録を無効化、ログイン用ユーザーを作成（kentosudo04@gmail.com）
- メール＋パスワードのログイン、未ログイン時は /login へ移動（src/proxy.ts）
- 下部タブ付きの空画面（ホーム/ウォッチ/ポートフォリオ/設定）、空状態の案内、ログアウト、端末に合わせたダークモード
- Vercel にデプロイ: https://onepiece-card-watch.vercel.app

### フェーズ2: カード登録（2026-12-18）
- DB: `games`（onepiece）と `cards`（user_id・game_id・バージョン・PSA10・日本語版などを列で持つ）、RLSで本人のみ。未ログインは読めないことを確認
  - SQL は `supabase/migrations/20261217195541_create_cards.sql`。**Supabase 管理画面の SQL Editor で実行して反映済み**
    （CLI のログインが別の Supabase アカウントに入ってしまったため。CLI はログアウト済み）
- 画面: カード追加 `/cards/new`、詳細 `/cards/[id]`、編集 `/cards/[id]/edit`、削除（確認ダイアログ）、
  CSV一括登録 `/cards/import`（ひな形DL・取り込み前プレビュー・行ごとのエラー表示・同じ番号＋バージョンは上書き）、
  ウォッチリスト `/watchlist`（検索・要確認/停止中の絞り込み・バージョン表示。相場の列は「—」）
- カード番号は全角・小文字でも OP05-119 形式に直す。同じ番号でもバージョン違い（レッドスーパーパラレル等）は別カード
- テスト: vitest（`npm test`）で CSV 読み込み等 8件
- コミパラ下書き `data/comipara_draft.csv`（49枚・全件「要確認」・メモに元レアリティと出典URL）を取り込み済み
  - 8件はコミパラか不確かだが Kento の指示で監視対象に入れた（4周年スーパーパラレル、サイン入り、OP11イベント漫画背景、OP17-079 リーダー）
  - 公式カードリストとは未照合（公式サイトが自動取得を拒否）。OP-18 より後の弾・PRB-03・再録プロモは未調査

## 進行中: フェーズ3（eBay の価格取得）— eBay Developers の承認待ちで一時停止中
### 公式で確認したこと（2026-12-18、developer.ebay.com の browse_api.json ほか）
- Browse API は「Limited Release」ではない（Deal/Feed/Offer は限定）→ 通常の開発者アカウントで本番利用できる
- 認証: Client Credentials、token URL `https://api.ebay.com/identity/v1/oauth2/token`、scope `https://api.ebay.com/oauth/api_scope`
- 検索 `GET /buy/browse/v1/item_summary/search`: limit 最大200、合計最大10,000件。filter `buyingOptions:{FIXED_PRICE}`, `deliveryCountry:JP`
- 送料は `X-EBAY-C-ENDUSERCTX: contextualLocation=country%3DJP` で日本向けに。輸入関税 `importCharges` は getItem の shippingOptions にだけある
- 呼び出し上限は「Buy API は別ライセンス」の注記あり。Browse の具体的な数値は公式ページで未確認（登録画面では 5,000回/日）→ 承認後に実測
### できたこと
- DB: `settings`（設定値・根拠URL・要確認）、`listings`（出品）、`listing_prices`（価格履歴）、`fetch_runs`（取得記録）。RLS 済み・未ログイン拒否を確認
  - SQL: `supabase/migrations/20261217201349_create_listings.sql`, `20261217201350_seed_match_settings.sql`（SQL Editor で反映済み）
  - 初期設定（全件要確認）: 除外キーワード、バージョンの言い換え、優先順、eBay 検索条件
- タイトル判定 `src/lib/matching/title.ts`（番号・PSA10・言い換え・除外、通常版とレッドの区別）＋テスト
- eBay 取得 `scripts/fetch-ebay.ts`（`npm run fetch:ebay`、`--card OP05-119`、`--dry-run`）
  - 新規出品だけ getItem で関税を取得、値下げで価格履歴、検索から消えたら getItem で売り切れ／削除を判定
- カード詳細に出品一覧（販売中・終了）と「これは別物」、ウォッチリストとカード詳細に取得状況（取得エラー表示）
### 残り（承認後）
1. eBay Developers の承認 → Production キーセット発行（必要なら Marketplace Account Deletion 通知の免除申請）
2. Kento が `.env.local` に `EBAY_CLIENT_ID` / `EBAY_CLIENT_SECRET` を貼る（`SUPABASE_SECRET_KEY` は貼り付け済み・接続確認済み）
3. `npm run fetch:ebay -- --card OP05-119 --dry-run` で検索語（設定 `ebay.search.query_template`、既定 "{card_number} PSA"）と判定を確認 → 本保存
4. 全49枚で取得し、呼び出し回数を `fetch_runs.api_calls` で確認

## フェーズ4: 円換算・相場・お得判定（2026-12-18、eBay 承認待ちの間に先行して実施）
- DB: `fx_rates`（為替・全員共通）、`listing_daily_prices`（出品ごと・日ごとの最安の実質支払額）
  - SQL: `supabase/migrations/20261218090000_create_prices_fx.sql`, `20261218090001_seed_cost_settings.sql`（SQL Editor で反映済み）
  - 費用の設定（すべて要確認・根拠URLつき）: `cost.ebay`（カード海外手数料2%）、`cost.import_tax`（課税価格=商品代×0.6＋送料、1万円以下免税、関税3.2%、消費税10%）、
    `cost.snkrdunk`（トレカ即購入は手数料なし・配送料300円）、`cost.mercari`、`sell.snkrdunk`（9.5%・振込200/300円）、`sell.mercari`、`deal.rules`（15%・2倍で「かなりお得」・7日・3日・90日・30日）
- 計算 `src/lib/pricing/`（effective = 実質支払額、market = 相場・お得判定・相場の位置、summary = カード単位の評価）＋テスト（合計47件）
- スクリプト: `npm run fetch:fx`（Frankfurter v2、5通貨、1日1回）、`npm run record:daily`（販売中の出品の実質支払額を今日の日次価格に記録。同じ日は安いほうを残す）
- 画面: ホーム＝お得な出品一覧（お得な順）、ウォッチ＝実質最安値・相場・お得バッジ・「お得あり」絞り込み、
  カード詳細＝最安値・相場・90日の位置・30日の変化・日次最安値グラフ（7/30/90日）・出品ごとの実質額と内訳、
  設定 → 「手数料・判定の設定」（全設定の表示・変更・「要確認」を外す）
- 確認: テスト用出品3件と60日分の価格でホーム・ウォッチ・詳細の表示を確認 → テストデータは削除済み
- 確認できなかったこと: 個人輸入の「60%ルール」の公式ページ（税関のFAQに見当たらず）、メルカリの支払手数料・振込手数料の金額、トレカの関税分類（9504.40 か 4911 か）

## フェーズ5: 定期実行と LINE 通知（2026-12-18、LINE チャネル作成待ち）
### 公式で確認したこと
- LINE Messaging API: push `POST /v2/bot/message/push`（`X-Line-Retry-Key` で二重送信防止、409=受付済み）、reply は通数に数えない。
  署名 = Base64(HMAC-SHA256(チャネルシークレット, 加工前の本文))、ヘッダー `x-line-signature`。Flex カルーセルは最大12枚・50KB。無料プラン月200通（push は人数分）
- GitHub Actions: cron は UTC・遅延/欠落あり・60日無活動の Public リポジトリは自動停止。Secrets は `if:` で直接使えないので env 経由
### できたこと
- 表 `line_messages`（送信記録）・`notified_listings`（通知済みの出品）、設定 `notify.line`（要確認）
- `src/lib/notify/select.ts`: 通知する出品の選び方（初回／かなりお得へ昇格／さらに N% 値下がりで再通知、夜間停止、1日・月の上限）＋テスト
- `src/lib/notify/line.ts`（送信・署名検証）、`flex.ts`（カルーセル1通にまとめる）＋テスト
- `npm run notify`（`--dry-run` あり）、`scripts/lib/common.ts` の `sendAlert`（取得エラーを LINE へ、同じ内容は一定時間に1回）。fetch-ebay のエラー時に呼ぶ
- Webhook `/api/line/webhook`（署名検証、友だち追加/メッセージで送り先を設定 `notify.line_user_id` に自動保存）。proxy でログイン不要に
- `.github/workflows/hourly.yml`（毎時7分 UTC: eBay 取得※キーがあるときだけ → record:daily → notify）、`daily.yml`（UTC 0:40 = 日本 9:40: fetch:fx → record:daily）
- GitHub Secrets に `NEXT_PUBLIC_SUPABASE_URL` / `SUPABASE_SECRET_KEY` 登録済み。手動実行で2つとも成功を確認
- 設定画面に LINE 通知の状態・今月の通数・最近の送信・テスト送信。手数料の設定画面で on/off（チェックボックス）を編集可能に
### 残り（Kento の操作が必要）
- LINE 公式アカウント＋Messaging API チャネルを作る（どのプロバイダーか決める）→ チャネルシークレット・長期アクセストークン
- 置き場所: `.env.local`、Vercel（`LINE_CHANNEL_SECRET` / `LINE_CHANNEL_ACCESS_TOKEN` / `SUPABASE_SECRET_KEY`）、GitHub Secrets（`LINE_CHANNEL_ACCESS_TOKEN`）
- Webhook URL を `https://onepiece-card-watch.vercel.app/api/line/webhook` に設定 → 友だち追加 → 設定画面でテスト送信
- eBay 承認後: GitHub Secrets に `EBAY_CLIENT_ID` / `EBAY_CLIENT_SECRET`

## フェーズ6: メルカリ・スニダン（2026-12-18、メルカリのみ完了）
### 確認したこと
- robots.txt: メルカリ・スニダンとも検索・商品ページは禁止されていない（メルカリは /v1/ /v2/ /mypage/ 等が禁止）
- **スニダン利用規約 第7条1項13号: クローリング・スクレイピングでのアクセス・情報取得を明確に禁止** → 自動取得はしない（扱いは Kento に確認中。案: 価格の手入力）
- メルカリ利用規約・禁止行為ガイド（articles/258）: 自動収集を名指しで禁止する記載なし（包括的な運営妨害の禁止はある）→ Kento の了承を得て控えめに取得
- メルカリは似た商品も混ぜて表示するため「0件」はほぼ起きない。カード番号の一致で絞る
- 海外（GitHub の実行環境＝米国）から見ると価格が「US$」で表示される（cookie country_code）。所在地は偽らず、US$ を為替で円に戻して目安とする（2%以内の差は値動き扱いしない）
### できたこと
- `src/lib/mercari/parse.ts`（URL・価格・ブロック判定・なくなった判定・3時間ローテーション）＋テスト
- `npm run fetch:mercari`（`--card` `--all` `--dry-run`）。ログインなし・間隔6秒（最低5秒）・高い順＋最低価格2万円・オークション除外。
  ブロックを疑ったら fetch_runs=blocked で止めて LINE 通知（回避しない）。価格が1件も読めないときもエラーで止める
- 設定 `mercari.search`（要確認、DB に追加済み。ファイルは migrations/20261218110000）
- hourly.yml にメルカリ取得を追加（手動実行で「mercari_card」に番号を入れると1枚だけ試せる）。Actions で OP05-119 の取得成功
### 残り
- スニダンの扱いを Kento に決めてもらう

## フェーズ7: ポートフォリオ（2026-12-18）
### できたこと
- 表 `holdings`（所有カード。カード削除は所有記録があると不可）・`portfolio_snapshots`（毎日の評価額）
- `src/lib/portfolio/calc.ts`: 売却手数料（sell.* 設定）・手取り見込み・含み/確定損益・合計・CSV（数式にならない加工・BOM）＋テスト、`schema.ts`（入力チェック）＋テスト
- 画面: ポートフォリオ（含み損益・評価額・手取り見込み・確定損益・推移グラフ・所有中/売却済み一覧・CSV書き出し）、登録・編集（売却）・削除。
  カード詳細に「持っているカードとして登録」
- `record:daily` が毎日の評価額も記録。テスト登録→売却→CSV→削除まで画面で確認済み（テストの記録は削除済み）

## LINE 接続（2026-12-18 完了）
- 公式アカウント「ワンピカード相場ウォッチ」@399xzixq（プロバイダー Kento、Channel ID 2013253068）。Webhook ON・応答メッセージ OFF
- キー: .env.local / Vercel（LINE_CHANNEL_SECRET, LINE_CHANNEL_ACCESS_TOKEN, SUPABASE_SECRET_KEY）/ GitHub Secrets（LINE_CHANNEL_ACCESS_TOKEN）
- 本番 Webhook の署名確認 OK、友だち追加で送り先登録済み、テスト通知送信済み
- Vercel の「再デプロイ」ボタンは本人確認コードを求められる → 空コミットを push して再デプロイする
- スニダン: 「お気に入りの新着お知らせメール」を Gmail 側で読む案を検討中（メールで届き金額が書かれているか Kento が確認）

## フェーズ8: 仕上げ（2026-12-18）
### できたこと
- 画面の色: 設定 →「画面の色」で 端末に合わせる / ライト / ダーク（端末ごとに保存）。ダーク用スクリプトは next/script（beforeInteractive）にして警告を解消
- メルカリ: 海外表示の US$ はメルカリ独自レート（約154.6円/ドル、市場162円）で約4.8%割高 → 設定 mercari.search.usd_markup_pct（4.8・要確認）で差し引く
- グラフの縦軸を「万」表示・値が1つでも目盛りが重ならないように（テスト付き）
- ウォッチリストのカード名を2行まで表示、設定一覧の「要確認」が折り返さないように
- ホーム画面に追加できるアイコン（/icon, /apple-icon）と manifest、日本語のエラー画面・「ページが見つかりません」画面
- 全テスト 87件・ビルド OK、スマホ幅（375px）のライト/ダークで主要画面を確認


- eBay Developers: 登録は「審査中（1営業日以上）」。承認後に本番用 App ID / Cert ID（Keyset）を発行
- Supabase 無料プランは「1週間アクセスがないと一時停止」→ フェーズ5の定期実行が動けば回避できる

## 追加対応（2026-12-18）
- スニダン: Gmail のお知らせメールから取り込む仕組みを追加（`/api/snkrdunk/mail`・Apps Script）。Kento が Apps Script を設定すれば動く
- 監視カード30枚の名前をスニダンの正式名称に変更（メールの件名から。今後もメール取り込み時に自動でそろえる）
- ウォッチリスト・カード詳細に、カード画像がなければ出品の写真を表示
- 相場を「3サイトの今の最安値（判定する出品自身は除く）」に変更。設定 deal.rules.market_mode で旧方式に戻せる
- 未対応: Apps Script の設定（Kento 作業）、eBay キー、PSA 画像（公式 API の条件確認が必要）
- スニダンの Apps Script を Kento の Gmail（kentosudo04）に設定済み。初回で21件取り込み、以後10分ごと
- 相場を「メルカリで直近30日に売れた価格の最安値」に変更（記録がたまるまでは3サイトの今の最安値で代用）。
  メルカリ取得で売り切れも読むようにした（1カードあたり3時間に2ページ・間隔5秒以上）
- メルカリの写真が読み込み遅れで消える不具合を修正（取れたときだけ上書き）
- ナミの誤通知（2026-12-18）: Apps Script 設定時に2日分の古いメールをまとめて取り込み、10時間前の出品（売れて 404）を通知した。
  相場も「他の出品1件（20万円の出品価格）」になっていた。→ スニダンはメールが60分より古い出品を通知しない
  （設定 snkrdunk.mail.notify_max_age_minutes）、販売中とみなす日数を1日に短縮
- 相場が代用中（売れた記録なし）のカードは LINE 通知しない（Kento 選択・設定 deal.rules.notify_on_fallback）

## 2026-12-18 スニダンの販売履歴の取り込み（スクショ・貼り付け）
- 相場の精度を上げるため、スニダンで実際に売れた価格を取り込めるようにした（サイトには自動アクセスしない）
  - 公式LINEにスクショを送る → Gemini が PSA10 の売れた日・金額を読み取り、カードを判別して記録 → LINE に結果を返信
  - カード詳細の「スニダンの販売履歴を貼り付けて記録」に文字を貼っても同じように記録
- 同じスクショを2回送っても重複しない（日付・金額・何件目かで識別）。PSA10 以外・日付不明・未来・1年より前は記録しない
- 相場は「直近30日に売れた価格（スニダン・メルカリ）の最安値」になる
- Gemini のモデルは gemini-3.5-flash-lite（gemini-2.5-flash は新規利用不可だった）。設定 `snkrdunk.sales` で変更できる
- GEMINI_API_KEY は .env.local と Vercel（Production・Preview）に登録済み
- 確認: ローカルで架空の履歴を貼り付け → 2件記録・相場が切り替わることを確認し、架空データは削除済み
- 未確認: 本番での LINE スクショ送信（Kento が実際のスクショを送って確認する）
- 修正（同日）: スニダンのアプリは長い商品名を「…」で省略し番号が写らないため、名前の前方一致・途中までの番号で絞ってカードを探すようにした。
  Gemini が混み合う（503）ときは2秒待ってやり直し、だめなら予備モデル（設定 snkrdunk.sales.fallback_models）で読む
- 追加（同日）: 名前の合うカードが複数あるスクショは、LINE の返信に候補の型番ボタン（クイックリプライ）を出し、押したカードに記録。
  押したときのスクショは Supabase Storage の非公開バケット `sales-refs`（refs/カードID/）に見本として保存し、次からは Gemini が見本と見比べて自動で決める（確信がなければボタン）。
  選択待ちは設定 `snkrdunk.sales_pending`（7日で消える）。試し画像で「ボタン→記録→見本で自動判別」「違うカードは取り違えない」を確認し、試しデータは削除済み
