# 配信画面の設定・スコア・メッセージ・バーンダウン・エフェクト

- **スコア＆メッセージオーバーレイ** (`/obs-overlay`) - メインのオーバーレイ表示。縦型配信用（640x300、左下の立ち絵の左に置く。左寄せで上の段にスコア（値が長くて幅に収まらなければラベルごと縮める）、下の段に暗い帯を敷いたメッセージと Tips。エフェクトは出さない）は `/obs-overlay/vertical`。本体は `src/presentation/stream/ScoreMessageOverlay.tsx`（`layout: 'landscape' | 'portrait'`）
- **バーンダウンチャートオーバーレイ** (`/burndown-overlay`) - 進捗状況を可視化。本体は `src/presentation/stream/BurndownOverlay.tsx`
- **エフェクトオーバーレイ** (`/effect-overlay`) - エフェクト（`/api/stream-data` の `lastEvent`。LOVE・STAR・SPARKLE・BUBBLE・SHOOTING_STAR・FIREWORKS）だけを画面いっぱいに出す（縦型配信用 1080x1920。エフェクトは vw / vh で広がるのでどの大きさでも使える）。開いた時点で出ていたものは出さない。TikTok のギフト・いいねの演出に使う。本体は `src/presentation/stream/EffectOverlay.tsx`

## データモデル

### StreamData インターフェース

`StreamData` は `src/application/stream/dto.ts`、設定の部分（`StreamSettings`・`BurndownData`・`MessagePreset`）は `src/domain/stream/settings.ts` で定義されています。

```typescript
export interface BurndownData {
  label: string;
  targetValue: number;
  entries: { score: number; timestamp: number }[]; // ポイント履歴
}

export interface MessagePreset {
  name: string;
  messages: { id: number; text: string }[];
}

// コントロールパネルで決める設定。SQLite（app_state のキー streamSettings）に保存する
export interface StreamSettings {
  transitionEffect: 'fade' | 'slide';
  transitionDuration: number;
  fontFamily: string;
  fontSize: number;
  messagePresets: MessagePreset[];
  activePresetName: string;
  burndown: BurndownData;
}

export interface StreamData extends StreamSettings {
  scoreLabel: string;                 // 設定とは別に保存（GET で合わせて返す）
  scoreValue: string;
  lastEvent: {                        // エフェクト。メモリだけ
    name: string;                     // 'LOVE' | 'STAR' | 'SPARKLE' | 'BUBBLE' | 'SHOOTING_STAR' | 'FIREWORKS'
    timestamp: number;
  } | null;
  revision: number;                   // クライアント再レンダリング用（メモリだけ）
  settingsStored: boolean;            // 設定が SQLite に保存済みか（localStorage からの移行用）
}
```

### API エンドポイント

**`GET /api/stream-data`**
- 現在の `StreamData` を取得
- オーバーレイが定期的にポーリング

**`POST /api/stream-data`**
- 設定（`StreamSettings`）の **送った項目だけ** を書き換えて SQLite に保存する（`parseStreamSettingsUpdate` で検証。知らない項目・不正な値・空は 400）。スコア表示は `/api/score-display`、エフェクトは PATCH で送るので受け付けない。`Content-Type: application/json` 必須（設定は SQLite に残るので、他サイトからの単純リクエストで書き換えさせない）
- コントロールパネルが、変わった項目だけをその場で送る
- `revision` が自動的にインクリメントされる

**`PATCH /api/stream-data`**
- `{event}`（`src/domain/stream/effect.ts` の `EFFECT_NAMES` = `LOVE` / `STAR` / `SPARKLE` / `BUBBLE` / `SHOOTING_STAR`、と `FIREWORKS`）で `lastEvent` だけを更新してエフェクトを出す（設定は変えない）
- コントロールパネルのエフェクトのボタン・文字起こしスクリプト（`tools/caption-stt/`）・バーンダウンのオーバーレイ（目標の達成で `FIREWORKS`）・TikTok LIVE 連携スクリプト（ギフト・いいね）から呼び出される。`Content-Type: application/json` 必須

## `/app/api/stream-data/route.ts` と `src/application/stream/streamService.ts`

- 設定は `streamService` が SQLite の `app_state`（キー `streamSettings`）に保存する（以前はメモリだけで、再起動で消えていた）。保存値の壊れた項目は既定値（`DEFAULT_STREAM_SETTINGS`）にする（`parseStoredStreamSettings`。ほかの項目は残す）。型・既定値・検証は `src/domain/stream/settings.ts`（クライアントからも使う）
- スコア表示（`scoreLabel` / `scoreValue`）は `scoreDisplayService` が SQLite の `app_state`（キー `scoreDisplay`）に別に保存し、`GET` で合わせて返す（リザルトの取り込みで書き換えた値を、コントロールパネルの保存で上書きしないため）
- `lastEvent` と `revision` はメモリだけ（`src/composition/state.ts` の `memory.stream`。再起動で消えてよい）
- 画面のテストで使う、何も保存していないときの応答は `src/application/stream/testing.ts` の `getInitialStreamData()`

## `/app/obs-overlay/page.tsx`

メインのオーバーレイ画面。本体は `src/presentation/stream/ScoreMessageOverlay.tsx`（縦型配信用の `/obs-overlay/vertical` と共通）。

- 1秒ごとに `/api/stream-data` をポーリング
- `ScoreDisplay` と `MessageScroller` を表示
- `lastEvent` に基づいてエフェクトをレンダリング
- `revision` が変更されたときに再レンダリング

## `/app/burndown-overlay/page.tsx`

バーンダウンチャート専用のオーバーレイ（250x584px）。本体は `src/presentation/stream/BurndownOverlay.tsx`。

- 1秒ごとにデータをポーリング
- 目標達成時（残りポイント ≤ 0）に `FireworksEffect` を表示（`PATCH /api/stream-data {event: 'FIREWORKS'}` でエフェクトだけを送る。設定を丸ごと送ると、開いたときの古い値でコントロールパネルの設定を上書きしてしまうため）
- `BurndownChart` コンポーネントを使用

## `/app/api/score-display/route.ts` と `src/application/stream/scoreDisplayService.ts`

スコア表示（`/obs-overlay` の `scoreLabel` / `scoreValue`）を、サーモンランのリザルトの取り込みのたびに自動で入れる機能。

- 値と設定 `{scoreLabel, scoreValue, autoUpdate}` は SQLite の `app_state`（キー `scoreDisplay`）。`GET /api/stream-data` は `StreamData` に合わせて返す。以前はコントロールパネルが `StreamData` を丸ごと POST していたので、サーバーで書き換えても次の保存で戻っていた。いまはパネルの POST に含めず、配信中の画面の「ときどき直すもの」の「直す」（`src/presentation/stream/ScoreDisplayPanel.tsx` の `ScoreDisplayEditor`）が `PATCH /api/score-display`（送った項目だけ書き換える。`Content-Type: application/json` 必須）で「反映」したときだけ保存する。自動更新の ON/OFF は設定の「スコア表示の自動更新」（`ScoreAutoUpdateCard`）。編集中は 3 秒ごとの読み込み直しで入力を上書きしない
- 自動更新（`updateFromImport`。値の決め方は `src/domain/stream/importedScore.ts` の `computeScoreDisplay`）: `PATCH /api/salmon/import` が succeeded で記録したあと、最新のバイト（`jobs` の最後）で決める。`autoUpdate` が false・値を決められないときは変えない。失敗しても取り込みは成功として返す
  - いつものバイト: 「現在のバイト評価」と評価（`formatGrade`。でんせつは `720` のように数字だけ、それ以外は `たつじん+3 450`）
  - ビッグラン / バイトチームコンテスト: 「ハイスコア」と、そのバイトの日時を含むスケジュールの枠（同じ種類）で記録したバイトのチームの金イクラの最大（`getShiftHighScore`。ビッグランは失敗も数え、チームコンテストはクリアだけ。ゲーム内のハイスコアに合わせた）。日時はイカリング3の表示（日本時間）なので `src/domain/salmon/playedAt.ts` の `parsePlayedAt` でエポックミリ秒に直す。スケジュール（非公式 API）が取れない・過去の枠で見つからないときは変えない
- 型・検証・既定値は `src/domain/stream/scoreDisplay.ts`（クライアントからも使う）

## `src/presentation/stream/ScoreDisplay.tsx`

スコアとラベルを表示するコンポーネント。

- `scoreValue` が変更されたときにアニメーションを実行
- 設定可能なトランジションエフェクト（slide/fade/scale/none）
- ESLint警告: `react-hooks/set-state-in-effect` を意図的に無効化（アニメーション目的）

## `src/presentation/stream/BurndownChart.tsx`

バーンダウンチャートを描画するコンポーネント。

- 折れ線グラフ（SVG）
- 目標値と現在値を表示
- プログレスバー（バーンアップ形式）
- 残りポイントと達成率を計算して表示

## エフェクトコンポーネント

すべてのエフェクトコンポーネント（`HeartEffect`, `StarEffect`, `BubbleEffect`, `SparkleEffect`, `ShootingStarEffect`, `FireworksEffect`）は以下のパターンに従います：

- **`isTriggered` プロップ**: エフェクトの表示をトリガー
- **`useEffect`**: `isTriggered` が `true` になったときにアニメーションを開始
- **Motion**: アニメーション用に `motion` ライブラリを使用
- **ランダム性**: アニメーション初期化時にランダム値を計算（`react-hooks/purity` 対応）
