# サーモンランの記録・スケジュール

バイトの種類（`jobKind`。ビッグラン・バイトチームコンテスト）と WAVE の上限・EX-WAVE の番号・バイトの詳細の保存・オオモノ討伐の集計（`bossRanking`）は、[salmon-import.md](salmon-import.md) に書いている（手入力の記録・表示にも関わる）。

## `/app/api/salmon/` と `src/application/salmon/recordService.ts` / `src/infrastructure/sqlite/salmonJobRepository.ts`

サーモンランの成績（金イクラ納品数・オオモノ処理数・デス数・クリア/失敗と到達WAVE・ステージ・支給ブキ）を記録する機能。

- 永続化は SQLite（`node:sqlite` の `DatabaseSync`）。パスは `OVERLAY_DB_PATH`（既定 `data/overlay.db`）。スキーマは初回接続時に `CREATE TABLE IF NOT EXISTS`
- 集計は **配信セッション単位**。最後に開始したセッションが「現在のセッション」。記録時にセッションが無ければ自動作成
- `GET /api/salmon`（`?sessionId=` で過去分）、`POST /api/salmon`（記録）、`PATCH /api/salmon {id, ...記録}`（修正。取り込んだバイトの日時・詳細は残し、詳細があれば自分の行の金イクラ・オオモノ・被救助数も合わせる）、`DELETE /api/salmon?id=`（取り消し）、`GET/POST /api/salmon/sessions`（一覧・開始）。POST は `Content-Type: application/json` 必須
- 流れは `recordService`（セッションの自動作成・合計）、SQL は `salmonJobRepository`、入力の検証は `src/domain/salmon/job.ts` の `parseJob`（取り込んだバイトの詳細は `jobDetails.ts` の `parseJobDetails`）。ほかの機能からは `src/composition/container.ts` の `salmonRecordService` を使う。画面からは型と定数（`domain/salmon`・`application/salmon/dto.ts`）だけを import する
- コントロールパネルの配信中の画面のサーモンランのカード（`src/presentation/salmon/SalmonRunPanel.tsx`）は API に直接保存する。手入力・修正は `src/presentation/salmon/SalmonJobDialog.tsx` のダイアログ。新しいセッションの開始は準備の画面の「配信を始める」（`src/presentation/salmon/StreamStartCard.tsx`。始めたら配信中の画面に移る）、過去のセッションは振り返りの画面（`src/presentation/salmon/SalmonPastSessionsCard.tsx`）
- テストは `vite.config.mts` の `OVERLAY_DB_PATH=:memory:` で実データに触れない。各テストの前に `src/composition/testing.ts` の `resetForTest()` で空の DB に差し替える

## `/app/api/salmon-schedule/route.ts` と `src/domain/salmon/schedule.ts`

サーモンランのスケジュール（ステージ・支給ブキ・残り時間）を表示する機能。

- 非公式 API（https://spla3.yuu26.com/）の `coop-grouping/schedule` と `coop-grouping-team-contest/schedule` をサーバー側で中継する。利用規約に従い、連絡先（リポジトリの URL）入りの User-Agent を付ける
- 外部 API へのアクセスは 5 分キャッシュ（`CACHE_TTL_MS`）で抑え、同時のリクエストは1回にまとめる。失敗したら直前の値を返し、1 分（`RETRY_AFTER_FAILURE_MS`）は再取得しない。一度も取れていなければ 502
- 外部 API の取得は 10 秒（`FETCH_TIMEOUT_MS`）で打ち切り、応答は 1 MB（`MAX_RESPONSE_BYTES`）を超えた時点で読むのをやめる（`readLimitedBytes`）。画像 URL は https のものだけ受け付ける
- 非公式 API の仕様変更に備え、`parseScheduleResults` は形が想定と違う要素を捨てる。開催中のものは `pickCurrentSchedule` で選び、同じ時間帯ならバイトチームコンテスト > ビッグラン > 通常の順に優先する
- サイドパネルの `schedule` スロット（`src/presentation/salmon/SalmonSchedule.tsx`）で表示する。画像は外部の署名付き URL なので `next/image` を通さず `<img>` で表示する
- コントロールパネルの配信中の画面のサーモンランの手入力は、開催中のステージ名・バイトの種類を初期値にする（手で記録したらその値を次の記録に引き継ぐ。取れなくても記録はできる）
- 取得・キャッシュは `src/infrastructure/splaSchedule/splaScheduleClient.ts`（`src/composition/container.ts` の `salmonSchedule.get()`。待たずにキャッシュを返すのは `peek()`。スコア表示の自動更新でシフトの区切りにも使う）。キャッシュは `globalThis` に置き、ルートをまたいで共有する。ルートはこれを返すだけ
- テストでは `fetch` を `vi.stubGlobal` で差し替え、`resetForTest()` でキャッシュを消す
