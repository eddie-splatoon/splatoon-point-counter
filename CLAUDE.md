# CLAUDE Code プロジェクトガイド: Splatoon Point Counter

このドキュメントは、Claude Codeがこのプロジェクトで効率的に作業できるように作成されたガイドです。

## プロジェクト概要

**Splatoon Point Counter** は、OBS向けのリアルタイム・データオーバーレイ・システムです。Next.js (App Router) とTypeScriptで構築されており、ストリーマーがコントロールパネルから配信画面上のオーバーレイをリアルタイムで制御できます。

## 機能の索引

機能ごとの仕様・設計の理由・注意点は `docs/features/` にあります。**機能を変えるときは、先に該当するファイルを読み、変えたら同じ PR で直してください**（機能の説明はこのファイルではなく、機能のファイルに書く）。新しい機能は `docs/features/` にファイルを作り、下の表に 1 行足します。

| 機能 | 画面（縦型配信用は `/vertical` を付ける） | API・スクリプト | 説明 |
|---|---|---|---|
| ランチャー・コントロールパネル | `/`、`/control-panel`（`/prepare`・`/review`・`/settings/[section]`） | — | [control-panel.md](docs/features/control-panel.md) |
| 配信画面の設定・スコア・メッセージ・バーンダウン・エフェクト | `/obs-overlay`、`/burndown-overlay`（縦型なし）、`/effect-overlay`（縦型配信用だけ） | `/api/stream-data`、`/api/score-display` | [stream.md](docs/features/stream.md) |
| 字幕・文字起こし | `/caption-overlay`（縦型なし） | `/api/caption`、`tools/caption-stt/` | [caption.md](docs/features/caption.md) |
| 実況テロップ | `/telop-overlay` | `/api/telop` | [telop.md](docs/features/telop.md) |
| 読み上げ（VOICEVOX） | `/voice-overlay`（音声だけ。縦型なし）、`/voice-credit-overlay` | `/api/speech`、`/api/voice` | [speech.md](docs/features/speech.md) |
| 休憩中 | `/break-overlay` | `/api/break` | [break.md](docs/features/break.md) |
| Twitch のクリップ | — | `/api/clip` | [clip.md](docs/features/clip.md) |
| Twitch・TikTok 連携 | — | `/api/twitch`、`/api/tiktok`、`tools/twitch-eventsub/`、`tools/tiktok-live/` | [twitch-tiktok.md](docs/features/twitch-tiktok.md) |
| サイドパネル・フォロワーゲージ・本日のお題 | `/side-panel-overlay`、`/follower-gauge-overlay`（TikTok 用は `/tiktok`） | `/api/side-panel` | [side-panel.md](docs/features/side-panel.md) |
| サーモンランの記録・スケジュール | —（サイドパネルに出す） | `/api/salmon`、`/api/salmon-schedule` | [salmon.md](docs/features/salmon.md) |
| リザルトの取り込み・お祝い | — | `/api/salmon/import`、`tools/salmon-result/` | [salmon-import.md](docs/features/salmon-import.md) |
| サーモンランの振り返り | `/salmon-review-overlay` | `/api/salmon/review` | [salmon-review.md](docs/features/salmon-review.md) |
| ブキ埋めカード | `/weapon-card-overlay`（縦型なし） | `/api/weapon-card` | [weapon-card.md](docs/features/weapon-card.md) |
| 視聴者参加の受付 | `/join-queue-overlay`、`/join-guide-overlay`（縦型配信用だけ） | `/api/join-queue` | [join-queue.md](docs/features/join-queue.md) |
| 画面スタンプ | `/screen-stamp-overlay` | `/api/screen-stamp` | [screen-stamp.md](docs/features/screen-stamp.md) |
| シャケみくじ | `/salmon-fortune-overlay` | `/api/salmon-fortune` | [fortune.md](docs/features/fortune.md) |

## 技術スタック

- **フレームワーク**: Next.js 16+ (App Router)
- **言語**: TypeScript 5+
- **UI/スタイリング**: Material-UI (MUI) v9, Tailwind CSS v4
- **アニメーション**: Motion (旧Framer Motion) v13
- **リアルタイム通信**: REST API + クライアントサイドポーリング
- **HTTPクライアント**: Axios
- **文字起こし**: mlx-whisper + Silero VAD (Python 3.12, `tools/caption-stt/`)
- **リザルトの読み取り**: macOS の Vision（OCR）+ pyobjc（iPhone ミラーリングの操作・撮影, Python 3.12, `tools/salmon-result/`）
- **Twitch連携**: EventSub WebSocket + Device Code Flow（Node 24 標準の `fetch` / `WebSocket` と型除去で実行, `tools/twitch-eventsub/`）
- **永続化**: SQLite（Node 24 標準の `node:sqlite`, `src/infrastructure/sqlite/`。`data/overlay.db`）
- **合成音声**: VOICEVOX（配信 PC で別途起動。`VOICEVOX_URL`、既定 `http://localhost:50021`）
- **テスト**: Vitest + React Testing Library + @testing-library/jest-dom
- **Linting**: ESLint 9 (Flat Config)
- **CI/CD**: GitHub Actions
- **コンテナ**: Docker + Docker Compose
- **Node.js**: v24.20.0 (Volta管理)
- **パッケージマネージャ**: pnpm v10 (`packageManager` / `volta` フィールドで固定)

## アーキテクチャとディレクトリ構造

オニオンアーキテクチャ（依存は内側の層にだけ向く）で分けています。**層のルールと設計の決めごとは [docs/architecture.md](docs/architecture.md)、ファイルごとの説明は [docs/directory-structure.md](docs/directory-structure.md)** にあります。

```
/
├── app/          # Next.js のルートだけ（page.tsx は src/presentation の部品を置くだけ。API は app/api/*/route.ts）
├── src/          # オニオンの各層（domain / application / infrastructure / composition / presentation）。import は `@/`（= src/）で書く
├── tools/        # 配信 PC で動かすスクリプト（文字起こし・リザルトの取り込み・Twitch・TikTok）
├── docs/         # 機能の説明（features/）・アーキテクチャ・設計書（design/）
├── public/       # 静的アセット
└── data/         # SQLite・Twitch トークン（Git / Docker イメージ管理外）
```

## 開発ワークフロー

### コーディング時の重要なルール

1. **既存ファイルの優先**: 新規ファイル作成は最小限に。既存ファイルの編集を優先
2. **テストコードの作成**: 新機能やバグ修正には必ずテストを作成
3. **テストファイルの配置**: 対象ファイルと同じディレクトリに `[name].test.{ts,tsx}` として配置
4. **過剰な設計を避ける**: 要求された変更のみを実装。不要なリファクタリングや追加機能は避ける
5. **後方互換性のハック禁止**: 未使用のコードは完全に削除

### 安全のためのルール

どの機能にも共通で守る（理由と詳細は `docs/features/`）。

- **API は localhost 前提で認証が無い**。LAN などに公開しない。`POST` / `PUT` / `PATCH` は `Content-Type: application/json` を必須にする（他サイトからの単純リクエストで操作させないため）
- **視聴者の名前・コメントの本文をログに出さない**（TikTok は ID も出さない）。サーモンランの味方の名前は API・配信画面・ログに出さず、画面キャプチャをリポジトリに置くときは塗りつぶす（公開リポジトリのため）
- **イカリング3 の API を直接呼ばない**（以前、非公式の API の利用で BAN されたため）

### テストの作成

```bash
# テスト実行
pnpm run test

# ウォッチモード
pnpm run test:watch

# カバレッジレポート
pnpm run test:coverage
```

#### テストのベストプラクティス

- **React Testing Library**: ユーザーの視点でコンポーネントをテスト
- **@testing-library/jest-dom**: マッチャー拡張（`toBeInTheDocument` など）
- **サーバー側のテストの準備**: `src/composition/testing.ts` の `resetForTest()`（空の DB とメモリの状態にする）を各テストの前に呼ぶ
- **`/api/stream-data` の応答が要る画面のテスト**: `src/application/stream/testing.ts` の `getInitialStreamData()` を使う
- **設定ファイルのテスト**: YAMLファイルは `fs` + `js-yaml` でパース・検証

### Linting

```bash
# Lintチェック
pnpm run lint

# 自動修正
pnpm run lint --fix
```

### CI/CDパイプライン

GitHub Actionsで以下のワークフローが実行されます：

1. **Lint**: ESLintでコード品質チェック
2. **Test**: Vitestでテスト実行 + カバレッジレポート
3. **Docker Build & Push** (mainブランチのみ):
   - Docker Hub
   - GitHub Container Registry (GHCR)

#### プルリクエスト時の動作

- Lint → Test の順に実行
- カバレッジレポートがPRコメントに投稿される
- すべてのチェックがパスしないとマージ不可

## ESLint規約とトラブルシューティング

### 自動修正の試行

エラーが発生したら、まず以下を実行：

```bash
pnpm run lint --fix
```

### よくあるESLintエラーと対応

#### 1. `import/order`

- **原因**: インポート文の順序やグループ分けが規則に違反
- **対応**: `pnpm run lint --fix` で自動修正

#### 2. `import/no-restricted-paths`・`no-restricted-imports`

- **原因**: 内側の層から外側の層（または、domain・application から Node・Next.js・React・axios）を import している（`docs/architecture.md` の依存のルール）
- **対応**: 無効化しない。内側の層に interface（ポート）を置いて外側で実装するか、コードを正しい層へ移す

#### 3. `react-hooks/exhaustive-deps`

- **原因**: フックの依存関係配列に不足がある
- **対応**:
  - 提案に従って依存関係を追加
  - 関数は `useCallback` でラップして安定化
  - 正当な理由がある場合は `// eslint-disable-next-line` でコメント付きで無効化

#### 4. `react-hooks/set-state-in-effect`

- **原因**: `useEffect` 内で直接 `setState` を呼び出している
- **対応**:
  - API の定期的な読み込みは `src/presentation/api/` の `usePolling`・`usePolledApi` を使う（使う側で無効化しなくてよい）
  - アニメーション起動など正当な理由がある場合はコメント付きで無効化
- **該当箇所**: `ScoreDisplay.tsx`, `BurndownChart.tsx`, `FireworksEffect.tsx`, `ControlPanelSettings.tsx`, 表示したときに設定を読み込むカード（`TelopPanel.tsx` など）

#### 5. `react-hooks/purity`

- **原因**: レンダリング中に `Math.random()` などの副作用のある関数を呼び出し
- **対応**: コンポーネント初期化時や `useEffect` 内で一度だけ計算し、状態/Refに保持
- **該当箇所**: エフェクトコンポーネントの `motion.div` `animate` プロパティ

#### 6. `@typescript-eslint/ban-ts-comment`

- **原因**: `@ts-ignore` の使用が制限されている
- **対応**: `@ts-expect-error` に置き換える
- **注意**: 本プロジェクトでは設定ファイルでこのルールを一時的に無効化

## Git Workflow

### ブランチ戦略

- **`main`**: 本番ブランチ（Docker自動デプロイ）
- **`staging`**: ステージング環境用
- フィーチャーブランチから `main` または `staging` にPRを作成

### コミットメッセージ

一般的な慣習に従う：

```
fix: スコア表示のアニメーションバグを修正
feat: 音声認識エフェクト機能を追加
test: BurndownChartコンポーネントのテストを追加
refactor: エフェクトコンポーネントのランダム値生成を改善
```

## Docker

### ビルドと起動

```bash
# ビルド
docker-compose build

# 起動
docker-compose up

# 停止とクリーンアップ
docker-compose down
```

### アクセス

起動後、`http://localhost:3000` でアプリケーションにアクセス可能。

## 追加情報

### パフォーマンス最適化

- オーバーレイは1秒ごとにポーリング（調整可能）
- `revision` フィールドでクライアントの不要な再レンダリングを防止

### 今後の拡張

新しい画面やオーバーレイを追加する場合：

1. 本体を `src/presentation/<機能>/` に作り、`/app` の新しい `page.tsx` からはそれを置くだけにする。API の読み込みは `src/presentation/api/`（`usePolledApi`・`useStreamFont` など）を使う
2. `src/presentation/shared/overlayPages.ts` の `OVERLAY_PAGES` に追加（映像の大きさ `size` を入れるとランチャーにプレビューが出て、設定の「OBS のブラウザソース」に大きさが出る）
3. 必要に応じて `StreamData` インターフェースを拡張
4. テストファイルを作成
5. `docs/features/` に説明を書いて、このファイルの「機能の索引」に足す。`docs/directory-structure.md` も直す
6. データの取得・再生に失敗したときのログは `console.warn` にする（`console.error` は開発モード（`pnpm dev`）で Next.js の「Issue」のバッジになり、OBS の配信画面に映るため。サーバーの再起動中や VOICEVOX が止まっているときなど、配信中に起こりうる失敗で出る）

## トラブルシューティング

### コントロールパネルの設定を読み込めない・保存できない

- 設定はサーバーの SQLite（`data/overlay.db` の `app_state`、キー `streamSettings`）にある。サーバーが起動しているか確認する

### テスト失敗

- `next/navigation` のモックが `vitest.setup.ts` で設定されているか確認
- `whatwg-fetch` がインポートされているか確認

### 型エラー

- `pnpm run build` でビルドエラーを確認
- `tsconfig.json` の設定を確認

## 参考リンク

- [Next.js App Router ドキュメント](https://nextjs.org/docs/app)
- [Material-UI ドキュメント](https://mui.com/material-ui/getting-started/)
- [Motion ドキュメント](https://motion.dev/docs)
- [Vitest ドキュメント](https://vitest.dev/)

---

このガイドを参考に、効率的にプロジェクトの開発を進めてください。
