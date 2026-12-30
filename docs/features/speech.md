# 読み上げ（VOICEVOX）

- **読み上げ（音声専用）オーバーレイ** (`/voice-overlay`) - 読み上げキューの文を VOICEVOX で音声にして順に再生（画面には何も出さない）。キャラクターのクレジット（`VOICEVOX:ずんだもん`）は `/voice-credit-overlay`（1920x1080。左下に小さく常に出す）、縦型配信用は `/voice-credit-overlay/vertical`

## `/app/voice-overlay/page.tsx` と `/app/api/speech/` / `/app/api/voice/`

合成音声（VOICEVOX）で、テロップなどを読み上げて配信に声を入れる機能。

- 読み上げキュー（`src/application/speech/speechService.ts`、サーバー専用）はインメモリ。`/api/speech` と `/api/telop` など複数のルートから使うので、ルートごとにモジュールが別に読み込まれても共有できるよう `globalThis`（`src/composition/state.ts` の `memory.speechQueue`）に置く。ほかの機能からは `src/composition/container.ts` の `speechService` を使う。1 件 100 文字まで（超えたら切り詰め）。笑いの「ｗｗｗ」は VOICEVOX のユーザー辞書の「ｗ＝ワラ」に 1 文字ずつ当たって「ワラワラワラ」になるので、`normalizeSpeechText` が続いた w / ｗ を「ｗ」1 つにまとめる（前後が英字のものは英単語とみなして変えない。辞書の「ｗ」は優先度を最大にしないと既定の「ダブリュー」に負ける）・最大 20 件・60 秒で破棄。ID は起動時刻から振る（サーバーを再起動しても、開いたままのオーバーレイが新しい読み上げを再生済みと取り違えないように）。`speechService.enqueue` は読み上げが無効・話者が未選択なら追加せず null を返す（`POST /api/speech` は 409）
- `/api/speech/audio?id=` はキューにある id だけを受け付け、VOICEVOX の `audio_query` → `synthesis` を中継して wav を返す（任意の文を読ませないため）。合成は ID ごとに 1 回だけ（`speechService.audioOf` が結果をキャッシュし、失敗したら次の要求で合成し直す。合成後に速度・音量を変えても、合成済みのものはそのまま）。VOICEVOX との通信（`src/infrastructure/voicevox/voicevoxClient.ts`）は 10 秒（`VOICEVOX_TIMEOUT_MS`）で打ち切り、応答は `audio_query` 1 MB・wav 20 MB を超えた時点で読むのをやめる。失敗したら 502
- 設定 `{enabled, speakerId, speakerName, speedScale, volumeScale, showCredit}` は SQLite の `app_state`（キー `voice`）。既定は無効。`speakerId` は VOICEVOX のスタイル ID、`speakerName` はクレジット表記（`voiceCredit` → `VOICEVOX:キャラ名`。スタイル名は付けない。規約で別の表記が決まっているキャラクター（もち子さん → `もち子(cv 明日葉よもぎ)`）は `CREDIT_NAMES` に足す）用のキャラクター名。`showCredit` は配信画面にクレジットを出すか（後から追加した項目なので、保存値に無ければ `parseStoredVoiceSettings` が true とみなす）。`/api/voice/speakers` は VOICEVOX の `/speakers` の中継で、歌唱用（`type` が `talk` 以外）のスタイルは除く（`parseSpeakers`）
- `speechService.enqueue(text, startAt)` で始める時刻を指定すると、その時刻まで GET に出さない（`speechService.listReady`。シャケみくじの演出に合わせる）
- オーバーレイ（`src/presentation/speech/VoiceOverlay.tsx`）は 0.5 秒ごとにキューを取得し、開いた時点でキューにあったものは再生しない。新しいものを 1 件ずつ順に `Audio` で再生し、再生できなかったとき（VOICEVOX 未起動・自動再生の拒否など）も止まらずに次へ進む
- コントロールパネルの設定の「読み上げ（VOICEVOX）」に `src/presentation/speech/VoiceSettingsPanel.tsx`（有効/無効・話者・速度・音量・テスト再生・クレジットの表示/非表示と表記）。VOICEVOX に接続できなくても保存済みの話者は表示する
- クレジットのオーバーレイ（`src/presentation/speech/VoiceCreditOverlay.tsx`、`layout: 'landscape' | 'portrait'`）: キャラクターの規約で、見る人が探したときにわかる場所にクレジットを書く必要があるので、配信画面に常に小さく出す（アーカイブ・クリップにも残る）。5 秒ごとに `/api/voice` をポーリングし、`showCredit` が true で話者があるときだけ出す。目立たせない（概要欄などにも書いている）ので、左下の角に小さく、共通設定のフォント（`/api/stream-data` の `fontFamily`）で、帯を付けずに少し透かして出す（landscape はスコア表示の下、portrait はロゴの下の余白）。取得に失敗したら直前の表示のまま
- テストでは `fetch` を `vi.stubGlobal` で差し替える（実際の VOICEVOX には接続しない）
