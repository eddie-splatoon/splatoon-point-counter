# ランチャーとコントロールパネル

- **ランチャーページ** (`/`) - 各画面へのアクセスポイント。全オーバーレイを iframe の縮小プレビューで常に表示し、カードのアイコン・プレビューのクリックで別タブで開く（読み上げは埋め込むと音声が鳴るのでプレビューしない）。ページの一覧は `src/presentation/shared/overlayPages.ts` の `OVERLAY_PAGES`（設定の「OBS のブラウザソース」と共通）。本体は `src/presentation/launcher/Launcher.tsx`
- **コントロールパネル** (`/control-panel`) - ストリーマーがデータを更新するUI

## `/app/control-panel/`（コントロールパネル）

配信のフェーズ（準備 → 配信中 → 振り返り）で画面を切り替える。設定は歯車の奥（親 Issue #125。設計書は `docs/design/control-panel/README.md`）。

画面の本体は `src/presentation/controlPanel/` の `LivePage`（配信中）・`PreparePage`・`ReviewPage`・`ControlPanelSettings`（設定）。

| 画面 | URL | 今の中身 |
|---|---|---|
| 配信中 | `/control-panel`（既定。配信中に開き直しても 1 手で戻れるように） | 3 列のカード: テロップ（`TelopBar`）→ エフェクト・クリップ（`EffectClipCard`）/ サーモンラン（`SalmonRunPanel`）→ ときどき直すもの（`TimelyFixesCard`）/ 視聴者参加（`JoinQueuePanel`）→ 本日のお題（`ChallengeChecklistCard`） |
| 準備 | `/control-panel/prepare` | 2 列のカード: 今日の配信（`StreamStartCard`）→ 本日のお題（`ChallengeEditorCard`）/ サイドパネル（`SidePanelSettingsPanel`）→ 参加型の準備（`JoinStreamerRatingCard`）→ 流すメッセージ・バーンダウン（`MessageBurndownCard`） |
| 振り返り | `/control-panel/review` | 今の見た目のままカードを縦に並べる（#131）: 振り返りの画像 → 過去のセッション（`SalmonPastSessionsCard`。画像は下で選んだセッション、選ばなければ今のセッション）→ ブキ埋め（`WeaponCardPanel`。画像・新しいカード）→ これまでの受付（`JoinHistoryCard`）→ 画面スタンプの集計（`ScreenStampHistoryCard`） |
| 設定 | `/control-panel/settings/[section]`（`src/presentation/controlPanel/settingsSections.ts` のメニュー。`/control-panel/settings` は最初のメニューへ移る） | テロップのプリセット（`TelopPanel`）・読み上げ（`VoiceSettingsPanel`）・画面スタンプ（`ScreenStampSettingsPanel`）・シャケみくじ（`SalmonFortuneSettingsPanel`）・スコア表示の自動更新（`ScoreAutoUpdateCard`）・見た目（フォント・メッセージの切り替え）・OBS のブラウザソース（`src/presentation/shared/overlayPages.ts` のすべて） |

- **狭い幅（600px 未満）のコンパクト表示**（#133。設計書 2・3 章、キャンバス LiveNarrow）: 判定は `src/presentation/controlPanel/compactLayout.tsx` の `useCompact`（MUI の `useMediaQuery(breakpoints.down('sm'))`）。ヘッダーはフェーズの切り替えをセレクト（`NativeSelect`。選ぶと `router.push`）に、休憩を「休憩」/「終わる m:ss」に、「変更はすぐ保存」は保存に失敗したときだけ出す。画面の端の余白は 12px。配信中の画面は `CompactLive` で、テロップ（先頭 10 個、キー 46px）→ サーモンラン（取り込み・手入力、戦績は 1 行）→ 視聴者参加（受付中だけ。状態・いまの人・次の人）→ 本日のお題、の後に折りたたみ 1 つ。カードの「ふだん使わない部分」（ほかのテロップ・記録の一覧・列の一覧・キケン度・お知らせ・受付を始める）は `CompactRest` で囲み、コンパクト表示のときだけ折りたたみの置き場（slot）に portal で描く（カードを 2 回描くと状態や読み込みが二重になるため。それ以外の画面ではその場に描く）。エフェクト・クリップとときどき直すものは、折りたたみの中にそのまま置く。折りたたみは閉じていても描いたまま `hidden` にする（置き場と中の状態を保つため）。カードは `useInCompactLive` で見出しを隠して詰める。配信中の画面は表示した後に幅が決まるまで何も描かない（`useCompactAfterMount`。狭い画面でいったん横長を描いてから作り直すと、読み込みが二重になるため）。600px をまたぐとカードは作り直される（開いていたダイアログは閉じる。リザルトの取り込みの進み具合は、`SalmonRunPanel` が表示したときに途中の取り込みを読み直して出し続ける）

- **設定の画面**（#132。設計書 6 章）: 左にメニュー（220px）、600px 未満はメニューを上のセレクト（`NativeSelect`。選ぶと `router.push`）にする。テロップのプリセットは 1 行に 1 つ（つまみ・番号のバッジ（先頭 10 個はピンク＝数字キー）・文の入力欄（`flex: 1 1 240px`）・4 つのアイコンのトグル（`aria-pressed`、40×40）・削除）で、幅が足りなければトグルが下に折り返す。文は打ち終えて `TEXT_SAVE_DELAY_MS`（500ms）待つか、入力欄から離れる・Enter で保存する（空・30 文字超は保存しない）。保存はそのときの最新のプリセットに重ねる（`presetsRef`。変わらない保存は送らない）。入力中は、自分の保存や読み込み直しで打っている文を書き換えない（末尾の空白が消えないように）。外せない ON のトグル（テロップとチャットの最後の 1 つ）は押せないが色は残す。OBS のブラウザソースは `OVERLAY_PAGES` の名前・URL（コピーのボタン）・大きさ（無ければ「音声のみ」）

- **配信中の画面**（#129。設計書 3 章）: 1280×900 でスクロールせずに全部見える（参加の受付中も。列は高さを決めてスクロール）ことが目標。列は `flex: 1 1 380px`（3 列目は 340px）で折り返し、DOM の順番 = 狭い幅で縦に並ぶ順番 = 優先度。外枠の `main` の最大幅は配信中の画面 1600px・準備と設定の画面 1200px（振り返りは 900px。`ControlPanelShell` の `pageMaxWidth`）。カードは `src/presentation/controlPanel/LiveCard.tsx`（見出しを section の名前にする。`hideTitle` で見出しを読み上げだけにする）。ときどき使うもの（手入力・すべての記録・クリップの履歴・スコア表示・ブキ埋めの手動）はダイアログ（`src/presentation/controlPanel/LiveDialog.tsx`）に入れ、開いたときだけ中身を描く。主ボタンは `tokens.height.hero`（64px）/ `live`（52px）
- **準備の画面**（#130。設計書 4 章）: 2 列（各 `flex: 1 1 420px`）。「配信を始める」は `POST /api/salmon/sessions` をしてから `router.push('/control-panel')`（失敗したら移らない）。本日のお題は追加・削除と並べ替え（つまみのドラッグ、またはつまみにフォーカスして ↑↓）だけで、達成のチェックは配信中の画面。メッセージのプリセットはチップ（`role=radio`）で選ぶ
- **テロップの「表示中」**: `TelopPresetsProvider` の `show` が `/api/telop` に成功したら、そのプリセットを `shownId` にして `TELOP_DISPLAY_DURATION` の間だけ枠をピンクにする（数字キーで出したときも。コメントだけのプリセットは配信画面に出ないので付けない）。11 個目以降は「ほかのテロップ（n）」で開き、開いているかを localStorage（`TELOP_MORE_OPEN_KEY`）に覚える

- **共通の外枠**: `app/control-panel/layout.tsx` が `src/presentation/controlPanel/ControlPanelShell.tsx` で包む。テーマ（`ThemeProvider`・`CssBaseline`）、ヘッダー（アイコン・フェーズの切り替え（`usePathname` で今の画面を塗る）・「変更はすぐ保存」・休憩のボタン・設定の歯車）、休憩中の帯、テロップの数字キーを持つ。画面をまたいで共有するものは `src/presentation/controlPanel/controlPanelContext.tsx` の `SaveStatusProvider`（保存の失敗をヘッダーに出す）と `TelopPresetsProvider`（テロップのプリセットを 1 回だけ読み込み、ボタン・数字キー・設定の編集で共有する。編集したら `reload`）
- **数字キー**: `src/presentation/telop/useTelopHotkeys.ts` を外枠で 1 回だけ使い、どの画面でも 1〜9, 0 で先頭 10 個を出す（入力欄・プルダウン（`role=combobox` / `option`）にフォーカスがあるとき・IME 変換中・修飾キー付き・キーリピートは無視。`isEditableTarget`）
- **休憩**: `src/presentation/break/BreakControl.tsx` の `useBreak` を外枠で 1 回だけ使い、ヘッダーのボタン（`BreakButton`。休憩中は塗りの「休憩を終わる m:ss」）とヘッダーの下の帯（`BreakBanner`）に渡す。点滅は帯とボタンの両方
- **テストのモック**: `vitest.setup.ts` の `next/navigation` のモックは `usePathname` が `/control-panel` を返す。外枠ごと描くテストでは、`/api/break`・`/api/telop` も `axios.get` に答えさせる。外枠の休憩の問い合わせを止めようと `setInterval` を差し替えると、Testing Library の `waitFor` も DOM が変わるまで待ち直さなくなるので差し替えない

- **見た目**: テーマは `src/presentation/theme/controlPanelTheme.ts`（`docs/design/control-panel/theme.ts` と同じ値。フォントだけ `app/control-panel/layout.tsx` の `next/font` が設定する CSS 変数を使う）。色・角丸・余白は `tokens` から取り、カードは面の色と 1px の枠だけ（影・グラデーション・すりガラスは使わない）。`spacing` は 4px 単位（`p: 4` = 16px）。カードの見出しは `src/presentation/controlPanel/SectionTitle.tsx`（MUI の Rounded のアイコン + 文字。見出しに絵文字は使わない）
- **保存**: すべて「その場で保存」（「OBSに反映」ボタンは無い）。設定を扱う画面は `src/presentation/stream/useStreamSettings.ts` を 1 回だけ使い、カード（`src/presentation/stream/StreamSettingsPanels.tsx`）に渡す。バーンダウン・メッセージ・フォント・切り替えエフェクトは、変えてから `SAVE_DELAY_MS`（500ms）待って、保存済みの値と比べて変わった項目だけを `POST /api/stream-data` で送る（入力途中の不正な値、たとえば数値の欄を空にした 0 は送らない。`isValidStreamSetting`）。保存は 1 つずつ順に送り、失敗したらヘッダーの「変更はすぐ保存」を赤い「保存できませんでした」に変えて、次の保存で送り直す。画面を離れるとき（アンマウント・`pagehide` は `fetch` の `keepalive`）は待っている変更をすぐに送る。応答で入力欄を上書きしない（打っている途中の文字を戻さない）
- **ローカルストレージ**: 設定には使わない（テロップの「ほかのテロップ」を開いているかだけ覚える）。以前は `'control-panel-state'` キーに設定（と開いていたタブ）を入れていたので、残っていればサーバーに保存が無いとき（`settingsStored` が false）だけ設定を 1 回送り、どちらでもキーを消す（`useStreamSettings`）。壊れていたら消す
- **エフェクトのトリガー**: 配信中の画面の `EffectClipCard` が `PATCH /api/stream-data {event}` でエフェクトだけを送る（ほかの設定は送らない。話した言葉で出すのは文字起こしスクリプト）

## ローカルストレージ

コントロールパネルは設定には使わない（設定はサーバーの SQLite に保存する。配信中の画面の「ほかのテロップ」を開いているかだけ `control-panel-telop-more-open` に覚える）。以前は `'control-panel-state'` キーに設定を入れていたので、残っていればサーバーに保存が無いときだけ 1 回送り、どちらでも消す（`src/presentation/stream/useStreamSettings.ts`）。
