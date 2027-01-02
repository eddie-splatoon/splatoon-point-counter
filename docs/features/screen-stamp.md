# 画面スタンプ

- **画面スタンプオーバーレイ** (`/screen-stamp-overlay`) - チャットの「ナイス」「ドンマイ」「カンスト」など（言葉だけのメッセージ・`!ナイス`・設定したフォロワースタンプ）を、ゲーム画面の右上に大きな文字（または設定した画像）で 2 秒出す（1920x1080）。縦型配信用（1080x1920）は `/screen-stamp-overlay/vertical`

## `/app/screen-stamp-overlay/page.tsx` と `/app/api/screen-stamp/route.ts`

チャットの反応を配信画面に大きなスタンプとして 2 秒出す機能。声を出さない日でも、チャットの反応が見えるようにする（依頼の仕様はナレッジベースの `workspaces/personal/output/twitch/handoff/screen-stamps-and-rewards.md` の 1 章）。

- 流れ: Twitch 連携スクリプトの `parseStampChat` が `channel.chat.message` の fragments から 2 つを作り、`POST /api/screen-stamp {action: 'chat', userId, text, emotes}` で送る（`handleStampChat`）
  - text: スタンプ・メンションを除いた文字（NFKC・ゼロ幅 / 方向制御文字の除去）。20 文字を超えるものは送らない
  - emotes: スタンプの名前（前から順・重複なし）
  - 配信者自身も出せる。`TWITCH_SPEECH_IGNORE` のボット・共有チャットのほかのチャンネルは除く
  - TikTok LIVE 連携スクリプト（`tools/tiktok-live/`）も同じ関数で TikTok のコメントを送る（userId は `tiktok:` 付き。TikTok のスタンプは未確認なので `emotes` は空。TikTok の配信の終わりでは `offline` を送らない）
  - 配信の終了（`stream.offline`）では `{action: 'offline'}` を送る
- 判定（`src/domain/screenStamp/screenStamp.ts` の `matchScreenStamp`）
  - 設定のフォロワースタンプの名前（`emotes`。例: `eddiesp2Nice`）がメッセージにあれば出す。絵を描き直すと ID も名前も変わるので、ID ではなく設定の名前で照合する
  - 無ければ、メッセージ全体が辞書の言葉（`label` と `words`）と完全に一致したときだけ出す（「ナイスじゃない」は出さない）
  - 正規化（`normalizeStampText`）: 参加受付と同じ `normalizeJoinText` のあと、先頭の「!」を 1 つと、末尾の「!」「ー」「ぅ」「〜」「~」と空白を除く
- 間隔（`src/application/screenStamp/screenStampService.ts` の `receiveChat`）: 同じスタンプは `SCREEN_STAMP_SAME_INTERVAL_MS`（10 秒）、どのスタンプも `SCREEN_STAMP_GLOBAL_INTERVAL_MS`（3 秒）に 1 回まで。制限中のものは捨てる（ためない）。いま出ているスタンプは `globalThis` のメモリに持つ
- 設定 `{enabled, stamps: [{id, label, words, emotes, imageUrl}]}` は `app_state`（キー `screenStamp`）に置き、`PUT {settings}` で保存する
  - `imageUrl` は https か public/ のパス（`/` から始まる）。空なら文字で描く
  - `emotes`・`imageUrl` は後から足した項目なので、無ければ空として扱う
  - 保存値が不正なら既定値（ナイス・ドンマイ・カンスト）を使う
- 集計: 配信の枠ごとに、スタンプごとの表示回数と出した人の数を `app_state`（キー `screenStampStats`）に残す
  - 名前・本文は残さない。人数を数える user_id はメモリだけ
  - 出すたびに今の枠を書き込み、`offline` で閉じる。サーバーを再起動しても閉じていない枠に数え続ける（人数は再起動の後に出した人だけ数え直す）
  - `offline` が届かなくても（スクリプトが止まっていたなど）、`SCREEN_STAMP_WINDOW_GAP_MS`（6 時間）スタンプが出なければ、最後に出した時刻（`lastShownAt`）で閉じる
  - 28 日（`SCREEN_STAMP_STATS_DAYS`）を過ぎたものは捨てる。振り返りの画面の `src/presentation/screenStamp/ScreenStampHistoryCard.tsx` に出す
- `GET` はオーバーレイ用（`{current, serverTime}`）。`?view=settings` で設定、`?view=stats` で集計を返す。POST / PUT は `Content-Type: application/json` 必須
- オーバーレイの本体は `src/presentation/screenStamp/ScreenStampOverlay.tsx`（`layout: 'landscape' | 'portrait'`）
  - 0.5 秒ごとにポーリングし、開いた時点で出ていたものは出さない
  - 経過時間はサーバーの時計どうしで測る
  - 文字はオレンジ #FF7A1A の地に紺 #121A34 の縁で、小さく弾ませる。画像が読み込めなければ文字で出す
  - 位置: landscape はゲーム画面の右上（`top: 72, right: 380`）、portrait は上部のサイドパネルの下の右寄せ（`top: 600`）
