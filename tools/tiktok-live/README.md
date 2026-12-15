# tiktok-live

TikTok LIVE の配信のイベントをアプリにつなぐスクリプト（`pnpm tiktok`）と、どんなイベントが取れるかを調べる下調べ用のスクリプト（`pnpm tiktok-probe`）です。

## 連携スクリプト（`pnpm tiktok`）

Twitch と同時に配信しているときに、TikTok のコメント・フォローを Twitch と同じようにアプリに流します（Issue #154）。

- **コメント** → `/api/speech`: 視聴者が起動中に初めてコメントしたら「〇〇さん、いらっしゃい！」（本文は読まない）、配信者自身のコメントは本文を読む。判定は Twitch 連携スクリプトの `chatToSpeech` をそのまま使う（名前の整え方・`!` コマンドと URL を読まない・読み上げが無効なら次のコメントで挨拶し直す）。ユーザー ID には `tiktok:` を付けて Twitch と区別する
- **コメント** → `/api/screen-stamp {action: 'chat'}`: 「ナイス」など言葉だけのコメントを画面スタンプに出す（Twitch 連携スクリプトの `handleStampChat` と同じ判定。辞書との照合・間隔の制限はアプリ側）。TikTok のスタンプ（`emote`）はまだ一度も届いていないので、言葉だけで照合する。配信者自身も出せる
- **フォロー** → `/api/telop {event: 'follow'}`: フォローのお礼のテロップ。続いたフォローをまとめる（15 秒）のはアプリ側なので、Twitch と TikTok のフォローが重なっても 1 回にまとまる
- **ギフト** → `PATCH /api/stream-data {event}`: エフェクトを出す。名前にハートを含むもの（ハートミーなど）は LOVE、ダイヤの合計（1 個のダイヤ × 個数）が 100 以上なら FIREWORKS、ほかは SPARKLE。連続で送れるギフト（バラなど）は送り終わり（`repeatEnd`）のときに 1 回だけ。ログにギフトの名前・個数・ダイヤ数と出したエフェクトを出す（決め方を見直すため。送った人は出さない）。縦型の画面には `/effect-overlay`（1080x1920）を置く
- 配信していないときに起動したら、配信が始まるまで 30 秒ごとにつなぎ直す。切断されたら 10 秒後につなぎ直す
- TikTok の配信が終わったら（`streamEnd`）止まる。Twitch と同時に配信しているので、参加の受付・画面スタンプの集計は閉じない（閉じるのは Twitch の配信の終わり）
- TikTok には何も書き込まない。視聴者の名前・本文・ID はログに出さない

```bash
pnpm --dir tools/tiktok-live install   # 初回だけ
pnpm tiktok
```

### イベントの記録（`data/tiktok-live-events.jsonl`）

TikTok は配信中にしか試せないので、1 回の配信から次に作るものを決められるよう、受け取ったイベントとアプリに送った結果を 1 件 1 行の JSON で追記します（`event_log.ts`）。**視聴者の名前・コメントの本文・ユーザー ID・メッセージ ID は書きません。**

| type | 書くもの |
|---|---|
| `start` / `stop` | 起動・終了（終了時は件数のまとめ） |
| `connected` / `disconnected` / `connectFailed` / `error` | 接続の様子（接続時のフォロワー数、エラーの種類） |
| `chat` | 文字数・`!` コマンドの名前（引数は書かない）・スタンプの数・配信者か・送られてから届くまでの遅れ（ミリ秒） |
| `speech` / `stamp` / `followTelop` / `giftEffect` | アプリに送った結果（読み上げたか、画面スタンプの判定、テロップ・エフェクトを出せたか） |
| `gift` | ギフトの ID・名前・ダイヤ数・連続で送れるか・個数・送り終わりか（全件） |
| `like` / `roomUser` / `follow` / `imDelete` | 数だけ（いいねの数と累計、視聴者数、フォロワー数、削除された件数） |
| `event` | 上以外のイベントの種類（最初の 1 回だけ項目の名前。値は書かない） |

`TIKTOK_EVENT_LOG` で書く場所を変えられます（`off` で書かない）。

| 環境変数（`.env.local`） | 内容 |
|---|---|
| `TIKTOK_USERNAME` | 配信する TikTok のユーザー名（必須） |
| `TIKTOK_SIGN_API_KEY` | 署名サーバー（Euler Stream）の API キー（任意。これまでの配信では不要だった） |
| `TIKTOK_APP_URL` | アプリの URL（既定 `http://localhost:3000`） |
| `TIKTOK_SPEECH_IGNORE` | 挨拶しないアカウントの @ID（カンマ区切り。ボットなど） |

## 下調べ用のスクリプト（`pnpm tiktok-probe`）

TikTok LIVE の配信から、どんなイベント（コメント・フォロー・いいね・ギフト・スタンプなど）が受け取れるかを確かめる下調べ用のスクリプトです。Twitch 向けの機能（初コメの読み上げ・フォローのお礼・画面スタンプ・参加の受付など）を TikTok にも広げる前に、何がどれだけ安定して取れるかを調べます。

**アプリの API には何も送りません。** 受け取ったイベントの種類ごとの件数と形（項目の名前・型・値が入っていた件数）だけを出します。

## 非公式のライブラリを使う

TikTok には、一般の配信者がライブのイベントを受け取れる公式の API がありません。そのため非公式のライブラリ [tiktok-live-connector](https://github.com/zerodytrash/TikTok-Live-Connector) を使います。

- **ログインしない・読むだけ**です。Cookie（`sessionid`）は渡しません。コメントの書き込み（`sendMessage`）など、アカウントで操作する機能は使いません
- TikTok の仕様が変わると壊れることがあります
- 接続の署名に外部のサーバー（Euler Stream）を使います。API キーが無くても試せますが、レート制限に当たるようなら [Euler Stream](https://www.eulerstream.com/) でキーを取って `TIKTOK_SIGN_API_KEY` に入れます（キーが要るかどうかも確かめたいことの 1 つです）

## 使い方

依存はこのディレクトリにだけ入れます（アプリ本体・Docker イメージ・CI には入りません）。

```bash
pnpm --dir tools/tiktok-live install
```

`.env.local`（リポジトリのルート）に配信する TikTok のユーザー名を入れます。

```
TIKTOK_USERNAME=your_tiktok_name   # @ は付けても付けなくてもよい
# TIKTOK_SIGN_API_KEY=...          # 任意
```

配信を始めてから、リポジトリのルートで起動します。

```bash
pnpm tiktok-probe
```

- Ctrl+C か配信の終了（`streamEnd`）で、まとめ（つながるまでの時間・接続 / 切断の回数・エラー・イベントごとの件数と形）を出して終わります
- 5 分ごとに件数だけの途中経過を出します
- 切断されたら 10 秒後につなぎ直します。最初につなげなかったとき（配信していない・ユーザー名が違うなど）は、まとめを出して終わります

## 確かめたいこと

1. 配信していないときに起動して、エラーの出方を見る
2. Twitch と同時に配信している間に起動し、配信の終わりまで動かす
3. サブ垢でコメント・フォロー・いいね・スタンプ・（できれば）ギフトを試し、まとめで次を見る
   - `chat` の `user.userId` に値が入るか（参加の受付の 1 人 1 枠に要る）
   - `emote` やコメントのスタンプの名前が取れるか（画面スタンプの照合に要る）
   - フォローのイベント（`follow` / `social`）が確実に来るか
   - 切断の回数・署名サーバーの API キーが要るか

結果は Issue にまとめ、本実装（TikTok のイベントを `/api/speech`・`/api/telop`・`/api/screen-stamp`・`/api/join-queue` に流す）の計画を立てます。

## ログに出さないもの

視聴者の名前・コメントの本文・ユーザー ID などの値は、ログ・ファイルに出しません（Twitch 連携スクリプトと同じ方針）。まとめに出るのは、項目の名前・型と、値が入っていた件数だけです。

例外として、配信全体の数（`PUBLIC_FIELDS`：フォローの `followCount`、視聴者数の `roomUser.total` / `totalUser`、いいねの累計 `like.total`）だけは値を出します。意味を確かめるためで、視聴者の個人情報は含みません。フォローを受け取るたびに `followCount` を出し、途中経過・まとめの件数の後ろに最新の値を添えます。つながったときは、部屋の情報（`roomInfo`）から配信者のフォロワー数（`data.owner.follow_info.follower_count` など。配列の中の視聴者の情報は見ない）を出します（フォロワーゲージの初期値に使えるかを確かめるため）。

ログをファイルに残して後から読むときは、`pnpm tiktok-probe > data/tiktok-probe.log 2>&1` で起動します（`data/` は Git の管理外。`| tee` は Ctrl+C で一緒に止まり、まとめが残らないことがあるので使わない）。
