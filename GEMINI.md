# GEMINI プロジェクト分析: スプラトゥーンポイントカウンター

## プロジェクト概要

このプロジェクトは、TypeScriptとApp Routerで構築された[Next.js](https://nextjs.org/)アプリケーションです。OBSのようなソフトウェアで使用するための、ライブストリーミング向けのリアルタイムデータオーバーレイシステムとして機能することを主な目的としています。

システムは主に4つの部分で構成されています。
1.  **ランチャーページ**: 各画面へのアクセスを提供する開始点。
2.  **コントロールパネル**: ストリーマーがリアルタイムでスコアやその他のデータを更新するためのUI。
3.  **スコア＆メッセージオーバーレイ** (`/obs-overlay`): 一般的なスコアとスクロールメッセージを表示するオーバーレイ。
4.  **バーンダウンチャートオーバーレイ** (`/burndown-overlay`): 特定の数値目標に対する進捗状況を表示するオーバーレイ。
5.  **バックエンドAPI**: 中央のデータオブジェクトを管理し、オーバーレイに更新をプッシュします。

## コアテクノロジー

-   **フレームワーク**: Next.js 14+ (App Router)
-   **言語**: TypeScript
-   **UI/スタイリング**: Material-UI (MUI) と Tailwind CSS。
-   **リアルタイム通信**: バックエンドはREST APIコールを通じてコントロールパネルから更新されるシンプルなインメモリストアを使用します。オーバーレイは定期的にバックエンドをポーリングして最新のデータを取得します。
-   **MCPサーバー**: GitHubの公式MCPサーバーが利用されており、Geminiはこれと連携して機能を活用できます。
-   **テスト**: Vitest と React Testing Library (RTL) が単体テストおよびコンポーネントテストに使用されます。
-   **パッケージマネージャ**: pnpm を使用します。依存関係のインストールは `pnpm install`、スクリプトの実行は `pnpm run <script>` で行います。ロックファイルは `pnpm-lock.yaml` で、使用するバージョンは `package.json` の `packageManager` / `volta` フィールドで固定されています。
-   **CI/CD**: GitHub Actions が Lint およびテストを実行する継続的インテグレーション（CI）ワークフローとして導入されています。

## データモデル

コアデータ構造である `StreamData` は `src/application/stream/dto.ts`（設定の部分は `src/domain/stream/settings.ts`）で定義されています。これはコントロールパネルとオーバーレイ間で共有されるすべての情報を表します。

```typescript
// From src/application/stream/dto.ts と src/domain/stream/settings.ts

export interface BurndownData {
    label: string;
    targetValue: number;
    entries: {score: number; timestamp: number}[]; // ポイントの履歴
}

export interface StreamData {
    scoreLabel: string;
    scoreValue: string;
    transitionEffect: string;
    transitionDuration: number;
    fontFamily: string;
    fontSize: number;
    messagePresets: MessagePreset[];
    activePresetName: string;
    lastEvent: {
        name: string;
        timestamp: number;
    } | null;
    burndown: BurndownData; // バーンダウンチャートのデータを追加
    revision: number; // For forcing re-renders in clients
}
```

## 主要ディレクトリとファイル

### `/app`
このディレクトリには、アプリケーションのルートとコアロジックが含まれています。

#### `/app/page.tsx` (ランチャーページ)
-   **目的**: アプリケーションの開始点。各オーバーレイ設定画面やプレビュー画面へのアクセスを提供するランチャーとして機能します。
-   **機能**: ボタンクリックで各画面を新しいタブで開くことができます。OBSでの利用を考慮し、コントロールパネルとプレビュー画面を同時に確認する際に便利です。
-   **将来の拡張**: 今後新しい画面が追加された場合、この `page.tsx` に導線となるボタンを追加する必要があります。

#### `/app/control-panel/page.tsx`
-   **目的**: ストリーマー向けの主要なUI。タブ形式のインターフェースで、オーバーレイのさまざまな部分を管理します。
    -   **スコア表示タブ**: メインスコアのラベルと値を更新するため。
    -   **バーンダウンタブ**: バーンダウンチャートのラベル、目標値、ポイント履歴を管理するため。
    -   **メッセージタブ**: メインオーバーレイのスクロールメッセージを制御するため。
    -   **共通設定タブ**: フォントやフォントサイズなどのグローバル設定と、エフェクトを手動で出すボタン。話した言葉（「ナイス」、「ありがとう」など）でのエフェクトは、文字起こしスクリプト（`tools/caption-stt/`）が `PATCH /api/stream-data` で出します。

#### `/app/obs-overlay/page.tsx`
-   **目的**: OBS向けの主要なオーバーレイ。バックエンドからデータをフェッチして、主要なスコアとスクロールメッセージを表示します。また、トリガーされたときに視覚効果（`Heart`、`Star`など）をレンダリングします。

#### `/app/burndown-overlay/page.tsx`
-   **目的**: バーンダウンチャート専用のオーバーレイ。250x584の解像度で、目標に対する進捗状況を、折れ線グラフとプログレスバーを含めて表示します。
-   **機能**: 目標達成時（残りポイントが0以下）に `FireworksEffect` をトリガーします。

#### `/app/api/stream-data/route.ts`
-   **目的**: `StreamData` オブジェクトの状態を管理するサーバーサイドAPIルート。オーバーレイからの `GET` リクエストとコントロールパネルからの `POST` リクエスト、文字起こしスクリプトからのエフェクトだけの `PATCH`（`{event}`）を処理します。処理の本体は `src/application/stream/streamService.ts` で、画面のテスト用の初期データは `src/application/stream/testing.ts` の `getInitialStreamData` です。

#### `/app/api/twitch/route.ts`
-   **目的**: Twitch のフォロワー数とフォロワー目標（`{followerTotal, goal, lastFollowAt, updatedAt, revision}`）をインメモリで保持するAPIルート。`tools/twitch-eventsub/` のスクリプトが `POST` し、オーバーレイが `GET` します。フォロワー名は保持しません。

#### `/app/api/salmon/route.ts` と `/app/api/salmon/sessions/route.ts`
-   **目的**: サーモンランの成績（金イクラ・オオモノ・デス・クリア/失敗・ステージ）を配信セッション単位で記録・集計するAPIルート。データは `src/infrastructure/sqlite/` の SQLite（`data/overlay.db`）に保存され、再起動後も残ります。データアクセスは `src/infrastructure/sqlite/salmonJobRepository.ts`、クライアントからも使う型・定数は `src/domain/salmon/job.ts` にあります。コントロールパネルの「サーモンラン」タブ（`src/presentation/salmon/SalmonRunPanel.tsx`）から操作し、表示は `src/presentation/salmon/SalmonStats.tsx` が担います。

#### `/app/side-panel-overlay/page.tsx` と `/app/api/side-panel/route.ts`
-   **目的**: 配信画面右側（250x584）のサイドパネル。上段にインクタンク型フォロワーゲージ（`src/presentation/followers/InkTankGauge.tsx`。Twitch のフォロワー目標、無ければコントロールパネルで手入力した目標を使う）、下段にコントロールパネルの「サイドパネル」タブ（`src/presentation/sidePanel/SidePanelSettingsPanel.tsx`）で選んだスロット（サーモンランのスケジュール / 本日の戦績 / 本日のお題 / バーンダウン。スケジュールは `/app/api/salmon-schedule/route.ts` が非公式 API を中継・キャッシュする）を表示します。下段は、常に表示する「固定枠」と、その下で一定時間ごとに1つずつ切り替える「ローテーション枠」に分かれ、どちらも複数選べます（同じスロットは両方に入れられない）。設定は SQLite の `app_state` に保存され、スロットの定義と検証は `src/domain/sidePanel/settings.ts` にあります。

#### `/app/telop-overlay/page.tsx` と `/app/api/telop/route.ts`
-   **目的**: 実況テロップ。コントロールパネル上部のテロップバー（`src/presentation/telop/TelopBar.tsx`。どのタブでも表示）のボタンかキーボードの 1〜9, 0、または「テロップ」タブ（`src/presentation/telop/TelopPanel.tsx`）の自由入力で `POST /api/telop`（`{presetId}` または `{text}`。`speak: false` を付けると読み上げない）し、オーバーレイが出してから 4 秒間だけ大きく表示します。いま出ているテロップはインメモリ、プリセット（`{id, text, speak, followFont}`。`followFont` は共通設定のフォントで表示するか）は SQLite の `app_state`（キー `telop`、`PUT /api/telop` で保存）に保持します。型と検証は `src/domain/telop/telop.ts` にあります。

#### `/app/voice-overlay/page.tsx` と `/app/api/speech/route.ts` / `/app/api/voice/route.ts`
-   **目的**: 合成音声（VOICEVOX）の読み上げ。`/api/speech` はインメモリの読み上げキュー（`POST {text}` で追加。読み上げが無効なら 409）、`/api/speech/audio?id=` はキューの 1 件を VOICEVOX（`VOICEVOX_URL`、既定 `http://localhost:50021`）で wav にして返します。`/api/voice` は読み上げの設定（有効/無効・話者・速度・音量。SQLite の `app_state` キー `voice`）、`/api/voice/speakers` は VOICEVOX の話者一覧の中継です。音声専用オーバーレイがキューをポーリングして 1 件ずつ順に再生します。キュー・設定は `src/application/speech/speechService.ts`、VOICEVOX との通信は `src/infrastructure/voicevox/voicevoxClient.ts`（どちらもサーバー専用）、型と検証は `src/domain/speech/voice.ts` にあります。設定 UI は `src/presentation/speech/VoiceSettingsPanel.tsx`（コントロールパネルの「テロップ」タブ）。

#### `/app/join-queue-overlay/page.tsx` と `/app/api/join-queue/route.ts`
-   **目的**: 視聴者参加型の受付。Twitch 連携スクリプトがチャットの `!参加 でんせつ820` / `!取消` を `POST /api/join-queue` に送り、受付の結果をそのメッセージへの返信で返します（同じ人へは 5 分・全体では 15 秒に 1 回まで）。評価の読み取り（表記ゆれの正規化。読めなくても受け付ける）と返信の文面は `src/domain/joinQueue/`（`rating.ts` と `messages.ts`）、列（メモリだけ。1 人 1 枠・20 人まで・受付中だけ受け付ける）は `src/application/joinQueue/joinQueueService.ts` にあります。配信画面には番号・表示名と部屋の推定キケン度（10% ごと。誰の評価かは出さない）だけを出し、個人の評価はコントロールパネルの「参加」タブ（`src/presentation/joinQueue/JoinQueuePanel.tsx`。受付開始・次の人・外す・受付終了・配信者の評価の入力・おすすめのキケン度・合流 / プライベートバイトのお知らせ）だけに出します。推定キケン度の計算（`estimateRoomHazard`）は `src/domain/joinQueue/hazard.ts` にあります。メッセージの削除・BAN / タイムアウト（`channel.chat.message_delete` / `channel.chat.clear_user_messages`）で列から外し、`stream.offline` で列を消します。EventSub に新しく接続し直したときは「参加」タブに警告を出します。受付の枠ごとの人数だけを SQLite（`app_state` の `joinQueueStats`）に 28 日分残します。

### `/tools/twitch-eventsub`
-   **目的**: `pnpm twitch` で起動する常駐スクリプト。Device Code Flow で認証し、EventSub WebSocket でフォローとゴールの通知を受信して `/api/twitch` へ送信します。チャットも受信し、初めてコメントした視聴者への挨拶（本文は読まない）と配信者自身のコメントを `/api/speech`（読み上げキュー）へ送ります（`chatToSpeech`）。チャットの `!参加` / `!取消` は `/api/join-queue` に送って返信します（`handleJoinCommand`）。削除・BAN・配信の終了・再接続も `/api/join-queue` に知らせます（`handleModerationEvent` / `publishReconnected`）。通知は `NotificationDeduper` で重複を除きます。トークンは `data/twitch-token.json`（Git 管理外）に保存されます。詳細は同ディレクトリの README を参照。

### `/components`
このディレクトリには、再利用可能なReactコンポーネントが格納されています。

-   `VoiceSettingsPanel.tsx`: コントロールパネルの読み上げ（VOICEVOX）の設定。話者の選択、速度・音量、テスト再生、クレジット表記の表示を扱います。
-   `TelopBar.tsx`: コントロールパネルの上部（タブの外）に常に出すテロップのボタンと、キーボードショートカット（1〜9, 0）。どのタブを開いていても使えます。
-   `TelopPanel.tsx`: コントロールパネルの「テロップ」タブ。自由入力（`TelopFreeInputCard.tsx`）とプリセットの編集（1 行は `TelopPresetRow.tsx`）を扱います。プリセットを保存したら `onPresetsChange` でテロップバーに読み込み直させます。
-   `ScoreDisplay.tsx`: メインスコアとラベルをレンダリングします。スコア値が変更されたときにアニメーションを含みます。
-   `BurndownChart.tsx`: 目標、残り値、折れ線グラフの可視化、バーンアッププログレスバーを含むバーンダウンチャートをレンダリングします。
-   `MessageScroller.tsx` / `RandomTipScroller.tsx`: スクロールするテキストを表示するためのコンポーネント。
-   **エフェクトコンポーネント** (`HeartEffect.tsx`、`StarEffect.tsx`、`FireworksEffect.tsx`など): オーバーレイで視覚効果をレンダリングする責任を負うコンポーネント。

### テスト関連ファイル
-   `vite.config.mts`: Vitestの設定ファイル。Reactプラグイン、JSDOM環境、テストファイルパターン、カバレッジプロバイダーなどを定義します。
-   `vitest.setup.ts`: テスト実行前のセットアップファイル。`@testing-library/jest-dom`のインポート、`whatwg-fetch`の有効化、`next/navigation`のモックを行います。
-   `**/*.test.{ts,tsx}`: コンポーネントやAPIルートのテストファイル。対象ファイルと同じディレクトリに配置されます。

### CI/CD関連ファイル
-   `.github/workflows/ci.yml`: GitHub ActionsのCI/CDワークフロー定義ファイル。以下の処理を実行します。
    -   **CI (継続的インテグレーション)**: `main`または`staging`ブランチへのプルリクエスト時、および`main`ブランチへのプッシュ時に、Lintとテストを自動的に実行します。プルリクエスト時には、Vitestによるテストカバレッジレポートが生成され、PRコメントとJob Summaryに投稿されます。
    -   **CD (継続的デリバリー)**: `main`ブランチへのマージ（プッシュ）をトリガーとして、Dockerイメージをビルドし、以下のコンテナレジストリにプッシュします。
        -   Docker Hub
        -   GitHub Container Registry (GHCR)

### Dockerでの起動
`docker-compose` を使用して、アプリケーションをコンテナ化された環境でビルドおよび実行できます。

1.  **Dockerイメージのビルド**:
    プロジェクトのルートディレクトリで以下のコマンドを実行します。
    ```bash
    docker-compose build
    ```
2.  **アプリケーションの起動**:
    ビルド後、以下のコマンドでアプリケーションを起動できます。
    ```bash
    docker-compose up
    ```
    アプリケーションは `http://localhost:3000` で利用可能になります。

3.  **停止とクリーンアップ**:
    アプリケーションを停止し、コンテナを削除するには、`docker-compose down` コマンドを使用します。
    ```bash
    docker-compose down
    ```

### `/public`
このディレクトリには、画像や `RandomTipScroller` で使用される `tips.tsv` ファイルを含む静的アセットが含まれています。

## 開発ワークフロー

### テストコードの作成
新機能の開発やバグ修正を行う際は、対象となる機能やコンポーネントに対応するテストコードを**常に一緒に作成**してください。
テストコードは、コンポーネントと同じディレクトリに `[ComponentName].test.tsx` または `[route].test.ts` の形式で配置してください。
これにより、コードの品質と信頼性を維持し、将来的な変更に対する安全性を高めます。

#### 設定ファイルのテスト
GitHub Issue TemplateのようなYAML形式の設定ファイルの場合、`fs`モジュールでファイルを読み込み、`js-yaml`ライブラリでパースした上で内容を検証するテストアプローチを採用しています。これにより、設定ファイルの構造と内容が期待通りであることを保証します。テストファイルは対象となる設定ファイルと同じディレクトリに配置します（例: `.github/ISSUE_TEMPLATE/2-bug-report.test.ts`）。


## ローカルストレージの使用

このプロジェクトでは、ブラウザのローカルストレージを活用して、`コントロールパネル` のユーザー設定を永続化しています。これにより、ページのリロード後も以前入力した値や選択状態が維持され、ユーザーエクスペリエンスが向上します。

### 目的
-   `コントロールパネル` でユーザーが入力した各種設定値（スコア表示、バーンダウンチャート、メッセージ設定、共通設定など）をブラウザ内に保存し、リロード時に自動的に復元します。

### ストレージキー
-   全ての関連データは、単一のキー `'control-panel-state'` を使用してローカルストレージにJSON形式で保存されます。

### データ構造
-   保存されるデータは `FormData` インターフェースに準拠します。これには、`scoreLabel`、`scoreValue`、`burndown` データ、`fontFamily`、`fontSize`、`messagePresets`、`activePresetName`、現在アクティブなタブ (`activeTab`) などが含まれます。

### データ保存と読み込みの挙動
-   **保存**: `コントロールパネル` 内のフォームデータ (`formData` ステートオブジェクト) が変更されるたびに、その最新の状態が自動的にローカルストレージに保存されます。
-   **読み込み**: `コントロールパネル` コンポーネントがマウントされる際、まずローカルストレージから `'control-panel-state'` キーでデータが読み込まれます。
    -   有効なデータがローカルストレージに存在する場合、そのデータがフォームの初期値として使用されます。
    -   ローカルストレージにデータがない、または破損している場合は、API (`/api/stream-data`) から取得したデフォルトの初期値が使用されます。

### データ破損時のハンドリングとキャッシュクリア
-   ローカルストレージに保存されたデータが何らかの原因で破損している、またはアプリケーションの現在のバージョンと互換性がない場合、データの読み込み時にエラーが発生します。
-   このような場合、ユーザーインターフェースにはエラーメッセージが表示され、「キャッシュクリア」ボタンが提示されます。
-   「キャッシュクリア」ボタンをクリックすると、ローカルストレージから `'control-panel-state'` のデータが削除され、ページがリロードされます。これにより、アプリケーションはクリーンな状態で起動し、APIからのデフォルト値が読み込まれます。

## ESLintの規約とトラブルシューティング

本プロジェクトでは、ESLintとTypeScript ESLintを使用してコードの品質と一貫性を保っています。開発中に遭遇する可能性のある一般的なESLintエラーと、それらへの対応方法を以下に示します。問題発生時の参考にしてください。

### 共通のトラブルシューティング
-   ESLintエラーが発生した場合は、まず `pnpm run lint --fix` を実行して自動修正を試みてください。多くの `import/order` や未使用変数などの問題はこれで解決します。

### よくあるESLintエラーとその対応

1.  **`import/order`**: インポート文の順序やグループに関するエラー。
    -   **原因**: インポート文が定義された順序規則（builtin, external, internalなど）に従っていない、またはグループ間に空行がない場合に発生します。
    -   **対応**: `pnpm run lint --fix` で自動修正されます。手動で修正する場合は、ESLintの設定（`eslint.config.mjs`）で定義されているグループ分けと改行規則に従ってください。

2.  **`react-hooks/exhaustive-deps`**: `useEffect`、`useCallback`、`useMemo`などの依存関係配列に不足があるエラー。
    -   **原因**: フック内で使用されている関数や変数が依存関係配列に含まれていないため、古い値がキャプチャされたり、不要な再実行が発生する可能性を示唆します。
    -   **対応**:
        -   原則として、ESLintの提案に従い、不足している依存関係を追加してください。
        -   関数が依存関係に含まれる場合、その関数を `useCallback` でラップし、その `useCallback` の依存関係も正しく定義することで安定させます。本プロジェクトの `ControlPanelPage.tsx` における `getPayload`, `handleTriggerEffect`, `handleVoiceCommand` の修正がこれにあたります。
        -   解決が難しい場合や、特定のパターンでパフォーマンス上の理由などから警告を抑制したい場合は、`// eslint-disable-next-line react-hooks/exhaustive-deps` を使用して無効化することができます。ただし、その理由をコメントで明確に記述してください。

3.  **`react-hooks/set-state-in-effect`**: `useEffect`内で同期的に `setState` を呼び出しているエラー。
    -   **原因**: `useEffect`内で直接 `setState` を呼び出すと、コンポーネントのレンダリングが連鎖的に発生し、パフォーマンスが低下する可能性があります。Reactのドキュメントでは、このようなパターンを避けることを推奨しています。
    -   **対応**: 本プロジェクトでは、プロパティの変更に基づいてアニメーションを開始するなど、特定のUI動作のためにこのパターンを使用している箇所があります（例: `ScoreDisplay.tsx`, `BurndownChart.tsx`, 各種エフェクトコンポーネント）。このような正当なケースにおいては、`// eslint-disable-next-line react-hooks/set-state-in-effect` を使用して警告を抑制しています。抑制する場合は、その意図をコメントで明確に記述してください。

4.  **`react-hooks/purity`**: `Math.random()` のような副作用のある関数をレンダリング中に呼び出しているエラー。
    -   **原因**: レンダー関数は純粋であるべきであり、`Math.random()`のような関数を直接呼び出すと、予測不可能な再レンダリングや結果の不一致を引き起こす可能性があります。
    -   **対応**: ランダムな値が必要な場合は、コンポーネントの初期化時、または`useEffect`内で一度だけ計算し、その値を状態やRefに保持して使用するようにコードをリファクタリングしてください。本プロジェクトでは、エフェクトコンポーネント（例: `BubbleEffect.tsx`, `HeartEffect.tsx`、`StarEffect.tsx`）の`motion.div` `animate`プロパティ内で発生し、アニメーションの初期化時にランダム値を決定するよう修正しました。

5.  **`@typescript-eslint/ban-ts-comment`**: `@ts-ignore` の使用に関するエラー（または推奨事項）。
    -   **原因**: `tsconfig.json`またはESLintの設定で、`@ts-ignore`の使用が制限されています。代わりに `@ts-expect-error` の使用が推奨されます。本プロジェクトでは、このルールが設定ファイル自体で構成上の問題を引き起こしたため、`eslint.config.mjs` で一時的に無効化しています。
    -   **対応**: `@ts-ignore` を `@ts-expect-error` に置き換えてください。ブラウザAPIのモックなど、特定のテスト環境においてTypescriptの型推論が困難な場合に、一時的に `// @ts-expect-error` を使用することがあります。