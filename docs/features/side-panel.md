# サイドパネル・フォロワーゲージ・本日のお題

スロットの中身の説明は、オオモノ討伐TOP3（`bossRanking`）が [salmon-import.md](salmon-import.md)、ブキ埋めカード（`weaponCard`）が [weapon-card.md](weapon-card.md)、スケジュール（`schedule`）が [salmon.md](salmon.md) にある。

- **サイドパネルオーバーレイ** (`/side-panel-overlay`) - 配信画面右側（250x440）。コントロールパネルで選んだスロットを表示。縦型配信用の横長レイアウト（990x440）は `/side-panel-overlay/vertical`。Twitch のフォロワーゲージは別のオーバーレイ `/follower-gauge-overlay`（250x144。サイドパネルの上に置く）、縦型配信用は `/follower-gauge-overlay/vertical`（260x440）。TikTok の画面にはこの 2 つではなく、TikTok のフォロワー数で動く `/follower-gauge-overlay/tiktok`（縦型配信用。260x440）を置く

## `/app/side-panel-overlay/page.tsx` と `/app/api/side-panel/route.ts`

配信画面右側（250x440）のサイドパネル。「スロット」を表示する。インクタンク型フォロワーゲージ（`src/presentation/followers/InkTankGauge.tsx`）は、配信先ごとにフォロワー数が違うので別のオーバーレイ（`src/presentation/followers/FollowerGaugeOverlay.tsx`。`/follower-gauge-overlay` は 250x144 でサイドパネルの上に置く、`/follower-gauge-overlay/vertical` は 260x440。TikTok 用の `/follower-gauge-overlay/tiktok` も 260x440）にしている。

- 本体は `src/presentation/sidePanel/SidePanelOverlay.tsx`（`layout: 'side' | 'vertical'`）。2 つのページはこれを置くだけ（page.tsx は default 以外を export できないため）
- 縦型配信（1080x1920）用の `/side-panel-overlay/vertical` は、画面上部の横長の枠（990x440、x=45 y=115 付近）に置く。設定は共通で、左にフォロワーゲージ、固定枠を左から横に並べ、最後の列でローテーション枠を切り替える（フォロワーゲージの列は無い。全幅を使う）。背景は透過（OBS 側の画像の上に重ねる）。カードは 250px 幅のままなので、`verticalSlotScale`（列数と `estimateSlotHeight` から、枠に収まる最大の倍率。上限 1.5。ローテーション枠は一番高いスロットに合わせる）で拡大率を決め、拡大前の大きさの領域を `transform: scale()` で拡大する。表示するものが無いスロットは列を作らず、拡大率の計算にも数えない（`canShow` を渡す）
- スロットの定義は `src/domain/sidePanel/settings.ts` の `SIDE_PANEL_SLOTS`（現在は `schedule` / `salmon` / `bossRanking` / `weaponCard` / `challenges` / `burndown`。並び順が、固定枠で上から並べる順とローテーションの順）。スロットを追加するときは、ここと `SIDE_PANEL_SLOT_LABELS`、`src/presentation/sidePanel/SidePanelOverlay.tsx` の `renderSlot`・`canShow` に足す（2 つのレイアウトで共通）。縦型レイアウトで使う高さの目安 `estimateSlotHeight` にも足す
- 設定 `{fixedSlots, rotationSlots, rotateSeconds, followerGoal, tiktokFollowerGoal, challenges}` は SQLite のキーバリュー `app_state`（`getAppState` / `setAppState`、キー `sidePanel`）に保存。保存値が不正（スロット削除後など）なら既定値を返す
- オーバーレイは2秒ごとに `/api/side-panel`・`/api/salmon`・`/api/stream-data`・`/api/salmon-schedule`・`/api/weapon-card` をポーリングし（1つが失敗しても他は表示を続ける）、スロットは「固定枠」と「ローテーション枠」に分かれる。固定枠（`fixedSlots`）は上から順に常に表示し、その下の残りのスペースでローテーション枠（`rotationSlots`）を `rotateSeconds` ごとに1つずつ motion のクロスフェードで切り替える（`pickRotationSlot`。ローテーション枠が空なら切り替えない。お題が0個・データ未取得など表示するものが無いスロットは飛ばす）
- 同じスロットを両方の枠に入れることはできず、両方の枠が空になることもできない。残りの高さいっぱいを使うスロット（`FULL_HEIGHT_SLOTS`、現在は `burndown`）は、固定枠に入れるときはそれ1つだけ（ローテーション枠も空）、ローテーション枠なら固定枠の下に表示できる。コントロールパネルでは、固定枠で選んだスロットはローテーション枠のボタンを無効にし、固定枠に移したスロットはローテーション枠から外す
- 固定枠が多いとローテーション枠の高さが足りず見切れる。`estimateSlotHeight` / `exceedsSlotArea` でスロットの高さの目安を合計し、サイドパネル（`SLOT_AREA_HEIGHT` = 約 440px）に収まらない見込みならコントロールパネルで警告する（保存は止めない）。スロットの見た目を変えたら目安の値も見直す
- 以前の保存形式（`visibleSlots`、さらに前は `activeSlot` と、`autoRotate` / `enabledSlots`）は、自動ローテーション ON ならローテーション枠だけ、OFF なら固定枠だけとして読み込む（既存の設定を既定値に戻さない）
- オーバーレイのテストは `motion/react` を単純な要素に置き換えている（クロスフェード中に古いスロットが残ると、待ち時間内に消えずに不安定になるため）
- コントロールパネルの準備の画面のサイドパネルのカード（`src/presentation/sidePanel/SidePanelSettingsPanel.tsx`）と本日のお題のカード（`src/presentation/sidePanel/ChallengeEditorCard.tsx`）は、`src/presentation/sidePanel/useSidePanelSettings.ts` を画面で 1 回だけ使って同じ設定を共有し、変更をその場で保存する。設定は丸ごと POST するので、保存のたびに最新の設定を GET し直して、変えた項目だけを重ねて送る（配信中の画面で付けたお題の達成などを戻さないため。お題の追加の id・削除・並べ替えも最新のお題から作る）。保存は 1 つずつ順に送り、失敗したらヘッダーの「保存できませんでした」と読み込み直し
- 既存の `/burndown-overlay` はそのまま残している（サイドパネルのバーンダウンスロットは花火エフェクトを出さない）
- Twitch 用のフォロワーゲージのオーバーレイは `/api/twitch`・`/api/side-panel`（`followerGoal`）・`/api/stream-data`（フォント）を 2 秒ごとにポーリングして表示する。値は `getFollowerProgress`（`src/domain/followers/progress.ts`）で決める: Twitch のクリエイターゴール（フォロワー型）を優先し、無ければフォロワー総数と手入力の `followerGoal`（設定に保存、`null` は未設定）。どちらも無い、または Twitch 連携スクリプトが未起動（`followerTotal: null`）ならゲージを出さない
- TikTok 用（`source="tiktok"`）は `/api/twitch` の代わりに `/api/tiktok` を読み、値は `getTikTokFollowerProgress` で決める: 目標は手入力の `tiktokFollowerGoal`、`null` なら次の `FOLLOWER_MILESTONE_STEP`（100）人きざみ（193 人なら 200、200 人に届いたら 300）。設定を読めるまでは出さない（手入力の目標があるのに自動の目標が一瞬出ないように）。インクは水色、手入力の目標に届いたときの数字はピンクで、見出しは「TikTok フォロワー目標」（`InkTankGauge` の `variant`）
- ゲージはフォローを受信すると（`lastFollowAt` の変化）インクを波打たせて `BubbleEffect` を出し、フォロワー数が増えて、それまでの目標（前回の値）に届いたときだけ `FireworksEffect` を出す（届くと同時に次の目標に変わる TikTok の自動の目標でも出る。目標の編集だけでは出さない。達成のたびに `key` で作り直して再生）。表示した時点の値では演出しない（オーバーレイの再読み込みで演出が出ないように）。泡と花火は vw / vh 基準なので、`absolute inset-0 z-50` でオーバーレイのルート（`relative`）全体を覆う
- `followerGoal`・`tiktokFollowerGoal`・`challenges` は後から追加した項目なので、保存済みの設定に無ければそれぞれ `null` / `null` / `[]` として扱う（既存の設定を既定値に戻さないため）。設定に項目を足すときも同じようにする
- 本日のお題（`challenges: {id, text, done}[]`、最大8個・各3行・改行を除いて40文字）はサイドパネル設定に含めて保存し、コントロールパネルで追加・削除・達成チェックする。`src/presentation/sidePanel/ChallengeList.tsx` は `done` が false → true に変わった瞬間だけスタンプを押す演出をする（前回の状態と比べてレンダー中に state を調整する。表示時点で達成済みのものやポーリングでは再生しない）。お題が0個なら何も表示しない
- お題の改行は配信者が折り返したい位置なので、`normalizeChallengeText` で各行の前後の空白と空行だけを除いて残し、オーバーレイ・コントロールパネルとも `white-space: pre-line` で表示する。入力欄は複数行（Enter は改行、Ctrl / ⌘ + Enter で追加）
