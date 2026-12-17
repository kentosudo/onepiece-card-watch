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

## 次にやること（フェーズ2: カード登録）
1. DB設計（cards テーブル等。user_id・game_id を持たせ RLS で本人のみ）
2. 監視カードの登録・編集画面、CSV一括登録
3. コミパラ一覧の下書きCSV（全件「要確認」）を作って Kento に確認してもらう
4. ウォッチリスト画面（この段階では相場の列は空）

## 未解決の課題・確認待ち
- eBay Developers: アカウント有効化と、本番用 App ID / Cert ID（Keyset）の発行（フェーズ3で）
- LINE: どのプロバイダーでチャネルを作るか（フェーズ5）
- メルカリ・スニダンが GitHub Actions の IP から取得できるか（フェーズ6冒頭でテスト）
- Supabase 無料プランは「1週間アクセスがないと一時停止」→ フェーズ5の定期実行が動けば回避できる
- ダークモードは今は端末設定に連動のみ。手動切り替えはフェーズ8で検討
