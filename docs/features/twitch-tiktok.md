# Twitch・TikTok 連携スクリプトとフォロワー数

- **Twitch連携スクリプト** (`tools/twitch-eventsub/`) - フォロワー数・フォロワー目標を EventSub で受信して `/api/twitch` へ送信。チャットの初コメの挨拶・配信者のコメントを `/api/speech` へ送信。`/api/clip` の依頼で Twitch のクリップを作成。チャットの `!参加` / `!取消`・削除・BAN・配信の終了・再接続を `/api/join-queue` へ、短いチャットとスタンプの名前を `/api/screen-stamp` へ、「!おみくじ」などを `/api/salmon-fortune` へ送る（Node, 依存なし）
- **TikTok LIVE 連携スクリプト** (`tools/tiktok-live/`) - 非公式ライブラリ `tiktok-live-connector` で、ログインせず読むだけで自分の配信につなぎ、コメントの初コメの挨拶・配信者のコメントを `/api/speech` へ、言葉だけのコメントを `/api/screen-stamp` へ、「おみくじ」などのコメントを `/api/salmon-fortune` へ、`!参加` / `!取消` とコメントの削除（`imDelete`）を `/api/join-queue` へ（返信できないので結果は `/api/speech` で読み上げる）、フォローを `/api/telop {event: 'follow'}` へ、フォロワー数を `/api/tiktok` へ、ギフトをエフェクト（`PATCH /api/stream-data {event}`。ダイヤの合計 100 以上は FIREWORKS、ハート系は LOVE、ほかは SHOOTING_STAR（流れ星）。連続で送るもの（`gift.type` が 1）は送り終わりに 1 回）とお礼の読み上げ（`/api/speech` に「〇〇さん、ハートミーありがとう！」。英語のギフト名の読みは `GIFT_SPEECH_NAMES`、無ければ「ギフト」。テロップには出さない）へ、いいねの合計が 30 の倍数を超えるたびに LOVE のエフェクトへ送る（`pnpm tiktok`。受け取ったイベントと送った結果を、名前・本文・ID を除いて `data/tiktok-live-events.jsonl` に記録する（`event_log.ts`。配信の後に読んで次を決める）。判定は Twitch 連携スクリプトの関数を import して使う。ユーザー ID に `tiktok:`。TikTok の配信の終わりでは受付・集計を閉じない）。下調べ用に、受け取れるイベントの種類・件数・形を記録する `pnpm tiktok-probe` もある（アプリの API には送らない）。依存はこのディレクトリにだけ入れ、テストは依存を読み込まない。Twitch 連携スクリプトを `.ts` の拡張子付きで import するため、`tsconfig.json` で `allowImportingTsExtensions` を有効にしている。視聴者の名前・本文・ID はログに出さない

## `/app/api/twitch/route.ts` と `tools/twitch-eventsub/`

Twitch のフォロワー数とフォロワー目標を受け取る機能と、チャットの読み上げ。

- 起動はリポジトリのルートで `pnpm twitch`（`.env.local` の `TWITCH_CLIENT_ID` が必須。初回はブラウザで承認）
- `tools/twitch-eventsub/twitch_eventsub.ts` は Node 24 の型除去でそのまま実行するため、enum・コンストラクタ引数プロパティなど型除去できない構文は使わない（`tools/twitch-eventsub/package.json` で ESM 指定）
- 認証は Device Code Flow（Public クライアント、スコープ `moderator:read:followers` / `channel:read:goals` / `user:read:chat` / `clips:edit` / `user:write:chat`。保存済みトークンにスコープが足りなければ承認し直す）。トークンは `data/twitch-token.json`（gitignore・dockerignore 済み）
- EventSub WebSocket で `channel.follow` v2 と `channel.goal.*`、`channel.chat.message` / `channel.chat.message_delete` / `channel.chat.clear_user_messages` / `channel.chat.clear` v1（どれも `user:read:chat`）、`stream.offline` v1（スコープ不要）を購読。通知は `NotificationDeduper` でメタデータの `message_id` の重複と 10 分より古いものを捨てる。フォロー通知では総数を加算し、60秒ごとに Helix から再同期して `/api/twitch` に送り直す
- フォロー通知のたびに `publishFollowTelop` で `POST /api/telop {event: 'follow'}` を送り、フォローのお礼のテロップ（演出・読み上げ付き）を出す（文言と、続いたフォローをまとめるのはアプリ側）
- テロップの「コメント」（`/api/telop` の `chat`）を `createChatPostProcessor` でチャットに書き込む（スコープ `user:write:chat`）。書き込んだコメントは下の配信者のコメントとして読み上げられる
- チャットは `chatToSpeech`（純粋関数）で読み上げる文を決め、`publishSpeech` で `/api/speech`（`TWITCH_SPEECH_API_URL`、既定は `TWITCH_API_URL` と同じホスト）へ送る。視聴者は起動中に初めてコメントしたときだけ「〇〇さん、いらっしゃい！」（**本文は読まない**。挨拶済みのユーザー ID はメモリの Set だけ。名前は表示名を文のようにして読ませる悪用を防ぐため `speakableName` で NFKC・制御文字の除去・同じ文字の連続の短縮・20 文字までに整え、空ならログイン名）、配信者自身は本文（NFKC で全角をそろえてから、`!` コマンド・URL を含むものを除く。コードポイント単位で 100 文字まで）。`TWITCH_SPEECH_IGNORE`（カンマ区切りのログイン名）のボットと、共有チャットでほかのチャンネルから届いたものは読まない。読み上げが無効（409）なら黙って捨てる。挨拶を送れなかったとき（無効・送信失敗）は `speakChatMessage` が挨拶済みから外し、次のコメントで挨拶し直す。**視聴者の名前やコメントはログに出さない**
- API は `{followerTotal, goal, lastFollowAt, updatedAt, revision}` をインメモリで保持（`followerTotal: null` はスクリプト未起動）。**フォロワー名は保持しない**。`POST` は `Content-Type: application/json` 必須。`getInitialTwitchData()` / `__TEST_ONLY_setTwitchData()` はテスト用
- スクリプトのテストは Vitest（CI 対象）

## `/app/api/tiktok/route.ts`

TikTok のフォロワー数を受け取り、TikTok 用のフォロワーゲージ（`/follower-gauge-overlay/tiktok`）に渡す。

- `{followerTotal, lastFollowAt, updatedAt, revision}` をインメモリで保持（`followerTotal: null` はスクリプト未起動）。**フォローした人の名前・ID は受け取らない**。`POST {followerTotal, lastFollowAt}` は `Content-Type: application/json` 必須。`getInitialTikTokData()` / `__TEST_ONLY_setTikTokData()` はテスト用
- 送るのは TikTok LIVE 連携スクリプト（`pnpm tiktok`）。つながったときは部屋の情報の数（`followersOnConnect`）、フォローでは届いた総数 `followCount`（`followersOnFollow`。1 回のフォローで 2 増えることもあるので足し算しない。総数が無いときだけ +1）を送る。60 秒ごとに手元の値を送り直す（アプリの再起動でゲージが消えたままにならないように。TikTok には問い合わせない）。フォローを外された分は、次のフォローのときか、つなぎ直したときに反映される
- TikTok からは目標の値を受け取っていないので、目標はサイドパネルの設定の `tiktokFollowerGoal` で決める
