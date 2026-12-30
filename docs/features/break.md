# 休憩中

- **休憩中オーバーレイ** (`/break-overlay`) - コントロールパネル上部の「休憩する」で、席を離れている間「休憩中・ちょっと待っててね🐟️」と経過時間を大きく出す（1920x1080）。縦型配信用（1080x1920）は `/break-overlay/vertical`

## `/app/break-overlay/page.tsx` と `/app/api/break/route.ts`

水・トイレなどで席を離れるときに「休憩中」を出し、戻ったときの解除忘れを防ぐ機能（Issue #123）。

- 状態は `src/application/break/breakService.ts` が `globalThis`（`src/composition/state.ts` の `memory.breakStore`）にインメモリで持つ（`{startedAt, voiceHeardAt, lastReminderAt}`。再起動で解除されてよい）。型・定数は `src/domain/break/break.ts`
- `GET /api/break`（`{active, startedAt, voiceHeardAt, serverTime}`）、`POST {action: 'start' | 'end'}`（休憩中に start しても開始時刻は変えない）、`POST {action: 'heard', resume}`（文字起こしスクリプトが発話のたびに送る。休憩中でなければ何もしない。`resume` なら終わる。開始から `BREAK_VOICE_GRACE_MS`（1 分）以内は離れる前のひとこととみなして無視し、それ以降は `voiceHeardAt` を記録して `BREAK_REMINDER_TEXT` を読み上げキューに入れる。読み上げは `BREAK_REMINDER_COOLDOWN_MS`（1 分）に 1 回）。`Content-Type: application/json` 必須
- コントロールパネルのボタンは `src/presentation/break/BreakControl.tsx`（`useBreak` を共通の外枠で 1 回だけ使い、ヘッダーのボタン `BreakButton` と、ヘッダーの下の帯 `BreakBanner` に渡す。どの画面でも押せる）。1 秒ごとにポーリングし、休憩中は経過時間と「休憩を終わる」を出す。`BREAK_LONG_MS`（10 分）を超えたか声を拾ったら赤く点滅させ、タブのタイトルにも出す（`⚠️ 休憩中 m:ss | 元のタイトル`）
- オーバーレイの本体は `src/presentation/break/BreakOverlay.tsx`（`layout: 'landscape' | 'portrait'`）。1 秒ごとにポーリングし、休憩中だけ半透明の暗幕に「休憩中」「ちょっと待っててね🐟️」と経過時間を出す。経過時間はサーバーの時計どうしで測る（`localBreakStart`）。フォントは `/api/stream-data` の `fontFamily`
- 文字起こしスクリプトは `BreakNotifier` が字幕のフィルタを通った発話ごとに `heard` を送る（合言葉は `BREAK_END_PATTERN`。「ただいま」「休憩終わり」「戻りました」など）。字幕・テロップ・エフェクトは止めない。`BREAK_MATCH=off` で無効
