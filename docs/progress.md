# 進捗

## 完了したフェーズ

### フェーズ0: 準備（2026-12-18）
- 要件の確認と開発計画（フェーズ0〜8）の承認
- Mac の開発環境を確認: Node.js v26.0.0 / npm 11.12.1 / Git 2.50.1 / Homebrew（すべて導入済み）
- アカウント
  - GitHub: `kentosudo` を新規作成
  - Vercel: 既存アカウントに GitHub を連携
  - Supabase: 既存アカウントに GitHub でログイン（既存組織「UPG Solutions LLC」・無料プラン・プロジェクト1つ）
  - LINE Developers: 既存の開発者アカウントでログイン確認
  - eBay Developers: `kentosudo` で登録申請（確認メール送信済み）
- 主要5画面のワイヤーフレーム作成・承認: https://claude.ai/artifact/NARUZW9v9NEFuqR1RSk3nD
- CLAUDE.md / docs/progress.md / .gitignore 作成、ローカルで git の初回コミット

## 次にやること（フェーズ1: 土台）
1. GitHub に Public リポジトリを作り、このフォルダを push（gh でログインが必要）
2. Next.js プロジェクト作成（App Router + TypeScript + Tailwind + shadcn/ui）
3. Supabase プロジェクト作成 → 接続、メールリンクログイン
4. Vercel へ初回デプロイ。スマホで「ログインして空のホーム画面（下部タブ付き）」が見えるところまで

## 未解決の課題・確認待ち
- Supabase: このアプリを「UPG Solutions LLC」組織に作るか、個人用組織を新しく作るか（無料プロジェクトは原則2つまで → 最新条件を確認）
- Supabase ログイン用メールアドレス（アプリのログインに使うもの）
- eBay Developers: アカウント有効化と、本番用 App ID / Cert ID（Keyset）の発行
- LINE: どのプロバイダーでチャネルを作るか（フェーズ5）
- メルカリ・スニダンが GitHub Actions の IP から取得できるか（フェーズ6冒頭でテスト）
