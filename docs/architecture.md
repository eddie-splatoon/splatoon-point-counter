# アーキテクチャ

オニオンアーキテクチャで、依存が内側の層にだけ向くようにする。機能が増えても、コードの置き場所と影響の範囲がわかるようにするため。

## 構成

```
src/
├── domain/<機能>/          純粋な型・定数・ルール・入力の検証
├── application/<機能>/     ユースケース（createXxxService(deps)）・ports.ts・dto.ts
├── infrastructure/         ポートの実装: sqlite/ memory/ voicevox/ splaSchedule/ http/
├── composition/            container.ts（組み立て）・testing.ts（テスト用のリセット）
└── presentation/           http/（ルートの共通処理） api/（API の読み込み） theme/ shared/ <機能>/（部品）
app/                        Next.js のルートだけ。page は presentation を、route は container を呼ぶだけにする
```

機能の名前は全層でそろえる: `telop` `speech` `salmon` `joinQueue` `fortune` `screenStamp` `sidePanel` `stream`（設定・スコア表示・エフェクト・字幕） `break` `clip` `followers`（Twitch / TikTok）。

## 依存のルール

同じ層の中は、どの層でも import してよい。

| 層 | 役割 | ほかの層で import してよいもの |
|---|---|---|
| domain | 純粋な型・定数・ルール・入力の検証 | なし |
| application | 処理の流れと、外部とのやり取りの interface（ポート）・画面に渡す型（`dto.ts`） | domain |
| infrastructure | ポートの実装（SQLite・メモリ・VOICEVOX・スケジュール API） | domain, application（ポート） |
| presentation | 画面の部品・API の呼び出し・ルートの共通処理 | domain, application の `dto.ts` だけ |
| composition | 組み立て | domain, application, infrastructure |
| `app/api` | 検証 → ユースケースの呼び出し → ステータスコード | composition, domain, application, `presentation/http` |
| `app/**/page.tsx`・`layout.tsx` | 部品を置くだけ | presentation, domain |

この表は ESLint（`eslint.config.mjs` の `LAYER_ZONES`。`import/no-restricted-paths` と `no-restricted-imports`）で守り、外れた import はエラーになる。テストは実物を組み立てて確かめるので対象外。domain と application では、`node:*`・Next.js・React・axios も使えない。`app/api` のルートは、infrastructure と、`presentation/http` 以外の presentation を import できない。`page.tsx`・`layout.tsx` は、application・infrastructure・composition を import できない。

`src/` のファイルは `@/`（= `src/`。`tsconfig.json` の `paths`）で import する。同じディレクトリのファイルだけ `./` で書く。

## 設計の決めごと

- **ポートは外部とのやり取りだけに作る**（DB・メモリの状態・外部の API）。時計と乱数はポートにせず、引数で渡す（`now = Date.now()` / `random = Math.random`）
- DI ライブラリは使わず、関数（`createXxxService(deps)`）で組み立てる
- よく使うポートは 2 つ（`src/application/shared/ports.ts`）: `StateRef<T>`（メモリの状態）と `SettingsStore<T>`（`app_state` に丸ごと保存する設定。未保存・壊れているときの値は、組み立てるときに渡す domain の `parseStored…` が決める）
- 読み書きだけの設定（サイドパネルなど）には service を作らず、container の `SettingsStore` をルートからそのまま使う
- 複数の書き込みをまとめるときは `src/infrastructure/sqlite/transaction.ts` の `inTransaction`（入れ子にしてよい）。サービスには `Transaction` ポートとして渡す
- 組み立ては `src/composition/container.ts`、メモリの状態の一覧は `src/composition/state.ts`。ルートは container の `xxxService` を呼ぶ。サービスどうしは引数で受け取る（例: テロップは `speech: Pick<SpeechService, 'enqueue'>`）
- テストは container の実物を使い、各テストの前に `src/composition/testing.ts` の `resetForTest()` で空の DB とメモリに戻す
- メモリの状態は `src/infrastructure/memory/globalState.ts` で `globalThis` に置く。Next.js ではルートごとにモジュールが別に読み込まれるので、モジュールの変数では共有できない
- JSON を受け取るルートは `src/presentation/http/readJson.ts` で本文を読む（`Content-Type` が JSON でなければ 415、壊れていれば 400。本文を使わないルートは `rejectNonJson` で確かめる）
- DB は使うときに開く（`src/infrastructure/sqlite/connection.ts` の `getDb`。`next build` がルートを読み込んだときに DB を作らないように）
- 古いパスからの re-export は残さない
- `page.tsx` には部品を置くだけにして、本体は `src/presentation/<機能>/` に置く（オーバーレイは `XxxOverlay.tsx`、コントロールパネルの画面は `controlPanel/XxxPage.tsx`）。複数の機能で使うものは、コントロールパネルのカードの共通部品（`LiveCard`・`SectionTitle` など）を `controlPanel/`、エフェクトを `stream/effects/`、そのほかのフックと定義を `shared/` に置く
- 画面が API を読むときは `src/presentation/api/` を使う
  - `getApi(path)`: 1 回読む。パスと応答の型の対応は `client.ts` の `ApiResponses` にあり、読む API を足したらここに足す
  - `usePolledApi([...paths], 間隔)`: 定期的に読んでそのまま表示するもの。いくつかの API をまとめて反映し、取れなかったものは直前の値のままにする
  - `usePolling(関数, 間隔)`: 定期的に読んで、自分で処理するもの（`pollApi` で読む。失敗したときの扱いも関数の中で決める）
  - `useStreamFont()`: オーバーレイの文字に使う、共通設定のフォント
  - 書き込み（POST・PATCH・PUT・DELETE）は、その部品から axios で送る
- `tools/salmon-result/salmon_result.py` は、ブキとオオモノの定義の TypeScript を Node の型除去で直接読む。この 2 ファイル（`src/domain/salmon/weapons.ts` と `src/domain/salmon/bosses.ts`）には import を書かない（ESLint で禁止している）
