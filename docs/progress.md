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

## 次にやること（フェーズ3: eBay の価格取得）
1. eBay Developers の Keyset（App ID / Cert ID）発行を確認、公式ドキュメントで Browse API の最新仕様・無料枠を確認
2. 出品テーブル（listings）設計、eBay アダプター（日本へ発送可・即決のみ・英語版除外・キーワード判定）
3. 1枚で試しに取得 → 結果を画面で確認

## 未解決の課題・確認待ち
- eBay Developers: アカウント有効化と、本番用 App ID / Cert ID（Keyset）の発行（フェーズ3で）
- LINE: どのプロバイダーでチャネルを作るか（フェーズ5）
- メルカリ・スニダンが GitHub Actions の IP から取得できるか（フェーズ6冒頭でテスト）
- Supabase 無料プランは「1週間アクセスがないと一時停止」→ フェーズ5の定期実行が動けば回避できる
- ダークモードは今は端末設定に連動のみ。手動切り替えはフェーズ8で検討
- 開発中、画面の自動更新時に「script tag」の警告が出ることがある（ダークモード用スクリプト。動作に影響なし、フェーズ8で整理）
