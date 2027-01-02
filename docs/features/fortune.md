# シャケみくじ

- **シャケみくじオーバーレイ** (`/salmon-fortune-overlay`) - コメントの「!シャケみくじ」「!おみくじ」「おみくじ」などで引いたおみくじ（大吉〜大凶）を、名前・文章と一緒に出して読み上げる（900x240 の帯。画面の上か下の空いているところに置く）。縦型配信用（1000x320）は `/salmon-fortune-overlay/vertical`。効果音は `/voice-overlay` から鳴る

## `/app/salmon-fortune-overlay/page.tsx` と `/app/api/salmon-fortune/route.ts`

視聴者がコメントひとつで遊べるおみくじ。「◯◯さんの今日の運勢はxxです。…」と出して読み上げる。

- 流れ: Twitch 連携スクリプトの `handleFortuneCommand`（判定は `parseFortuneCommand`。TikTok LIVE 連携スクリプトも同じ関数を使う）が `POST /api/salmon-fortune {action: 'draw', userId, userName, messageId}` で送る → `src/application/fortune/fortuneService.ts` の `draw` が抽選し、始める時刻 `startAt` を決めて順番待ちに入れ、読み上げを予約する → オーバーレイと `/voice-overlay` が 0.5 秒ごとに `GET` で受け取り、`startAt` に合わせて始める
- 引くコメント（`FORTUNE_PATTERN`）: スタンプを除いた全体が「!シャケみくじ」「!おみくじ」「!みくじ」「!鮭みくじ」など。TikTok の視聴者はコマンドをほとんど使わないので「!」は無くてもよい。「おみくじ引きたいな」のような文では引かない。配信者自身も引ける。ボット・共有チャットのほかのチャンネルは除く（前処理は `parseStampChat`）
- 運勢と確率は `FORTUNES`（良い順に、大吉 10・吉 17・中吉 30・小吉 20・末吉 12・凶 8・大凶 3。合計 100。札の色と効果音もこの順に合わせている）。文章は `src/domain/fortune/messages.ts` に運勢ごとに 20 本。`{boss}` は引くたびにオオモノの名前（同じ文に出てくるものは除く）、`{weapon}` はいまのシフトの編成のブキの名前になる（`fortuneWeaponNames`。スケジュールが取れない・ランダムの編成なら、クマサン印を除いた全ブキから選ぶ）。シフトや期間によって出ないもの（オカシラの名前・クマサン印のブキ）と、味方が困る動き（コンテナ前に居座る・スペシャルの温存など）をすすめる文は書かない。置き換えた後で 50 文字まで（読み上げの上限 100 文字に、名前と運勢を足しても収まるように。テストで確かめる）。同じ運勢の文章は、使い切るまでくり返さない。凶・大凶も笑える内容にし、引いた人の腕や人柄をけなす文は書かない
- 1 件は `FORTUNE_DISPLAY_MS`（12 秒。最初の `FORTUNE_SHAKE_MS` = 2.6 秒は箱を振る）。続けて引かれたら 1 件ずつ順番に出し、順番待ちは `FORTUNE_MAX_WAITING`（5 件）まで（超えたら `busy` で捨てる）。同じ人は `FORTUNE_USER_INTERVAL_MS`（1 分）に 1 回まで（`throttled`）
- 取り消し: コメントの削除・BAN / タイムアウト（Twitch は `handleFortuneModeration`、TikTok は `imDelete`）で `{action: 'removeMessage', messageId}` / `{action: 'removeUser', userId}` を送り、設定を無効にしたときはすべて、出ているものと順番待ち・予約した読み上げから外す（不適切な名前を止められるように。再生が始まった読み上げは止まらない）。オーバーレイと効果音には、始まる `FORTUNE_HANDOFF_MS`（1.5 秒）前になってから渡し、オーバーレイはサーバーから無くなったら途中でも消す（`useFortuneDraws` の `onGone`。鳴り始めた効果音は止めない）
- 読み上げは `speechService.enqueue(text, startAt)` で予約する。始める時刻までは `/api/speech` の GET（`speechService.listReady`）に出さないので、順番待ちの結果が画面より先に読まれない。読み上げの文（`fortuneSpeechText`）では、運勢はかな（「吉」を「よし」と読ませない）、WAVE は「ウェーブ」にする（読み間違いが見つかったら `SPEECH_READINGS` に足す）
- **効果音は `/voice-overlay` だけで鳴らす**（`useFortuneSound`）。横長と縦型の両方のオーバーレイを開いているので、そちらで鳴らすと二重に聞こえる。音声ファイルは使わず `src/presentation/fortune/fortuneSound.ts` が Web Audio API で合成する。箱と棒の動きと音のリズムは合わせてあるので、`FORTUNE_SHAKE_MS` や動きを変えたら両方を直す
- オーバーレイ（`src/presentation/fortune/SalmonFortuneOverlay.tsx`）は、開いた時点で始まっていたものは出さない。消すのは時刻で決める（`AnimatePresence` で消えるアニメーションの完了を待つと、OBS で表示していないシーンではアニメーションが止まり、出し終えたものが次と重なる）。箱の絵は自作の SVG
- 名前と user_id はメモリだけに持ち、ログには名前・本文を出さない（TikTok は ID も出さない。結果は `data/tiktok-live-events.jsonl` に `type: 'fortune'` で記録する）。設定 `{enabled, soundVolume}` は `app_state`（キー `salmonFortune`）に置き、`PUT {settings}` で保存する
- 設定の「試しに引く」（`{action: 'test', fortune?}`）は、連投の制限なし・無効のときでも引ける（名前は「テスト」）
