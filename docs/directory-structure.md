# ディレクトリ構造

ファイルを足す・動かす・消すときは、ここも直す。

```
/
├── app/                          # Next.js App Router
│   ├── page.tsx                  # ランチャーページ
│   ├── layout.tsx                # ルートレイアウト
│   ├── icon.svg                  # ファビコン（16px 用に簡略化した金イクラ）
│   ├── control-panel/
│   │   ├── layout.tsx            # コントロールパネルのフォント（next/font）と共通の外枠
│   │   ├── page.tsx              # 配信中の画面
│   │   ├── prepare/
│   │   │   └── page.tsx          # 準備の画面
│   │   ├── review/
│   │   │   └── page.tsx          # 振り返りの画面
│   │   └── settings/
│   │       ├── page.tsx          # 設定（最初のメニューへ移る）
│   │       └── [section]/
│   │           └── page.tsx      # 設定の画面
│   ├── obs-overlay/
│   │   ├── page.tsx              # メインオーバーレイ
│   │   └── vertical/
│   │       └── page.tsx          # メインオーバーレイ（縦型配信用 640x300）
│   ├── burndown-overlay/
│   │   └── page.tsx              # バーンダウンチャート
│   ├── caption-overlay/
│   │   └── page.tsx              # 字幕オーバーレイ
│   ├── follower-gauge-overlay/
│   │   ├── page.tsx              # フォロワーゲージ（サイドパネルの上）
│   │   ├── tiktok/
│   │   │   └── page.tsx          # TikTok のフォロワーゲージ（縦型配信用 260x440）
│   │   └── vertical/
│   │       └── page.tsx          # フォロワーゲージ（縦型配信用 260x440）
│   ├── side-panel-overlay/
│   │   ├── page.tsx              # サイドパネルオーバーレイ
│   │   └── vertical/
│   │       └── page.tsx          # サイドパネル（縦型配信用の横長レイアウト）
│   ├── telop-overlay/
│   │   ├── page.tsx              # 実況テロップオーバーレイ
│   │   └── vertical/
│   │       └── page.tsx          # 実況テロップ（縦型配信用 1080x1920）
│   ├── voice-overlay/
│   │   └── page.tsx              # 読み上げ（音声専用）オーバーレイ
│   ├── voice-credit-overlay/
│   │   ├── page.tsx              # VOICEVOX のクレジット
│   │   └── vertical/
│   │       └── page.tsx          # VOICEVOX のクレジット（縦型配信用 1080x1920）
│   ├── weapon-card-overlay/
│   │   └── page.tsx              # ブキ埋めカードオーバーレイ
│   ├── salmon-review-overlay/
│   │   ├── page.tsx              # サーモンランの振り返りオーバーレイ
│   │   └── vertical/
│   │       └── page.tsx          # 振り返り（縦型配信用 1080x1920）
│   ├── join-queue-overlay/
│   │   ├── page.tsx              # 視聴者参加の受付オーバーレイ
│   │   └── vertical/
│   │       └── page.tsx          # 視聴者参加の受付（縦型配信用 600x700）
│   ├── join-guide-overlay/
│   │   └── page.tsx              # 視聴者参加の合流のしかた（縦型配信用 1080x1920。画像は public/join-guide/）
│   ├── break-overlay/
│   │   ├── page.tsx              # 休憩中オーバーレイ
│   │   └── vertical/
│   │       └── page.tsx          # 休憩中（縦型配信用 1080x1920）
│   ├── effect-overlay/
│   │   └── page.tsx              # エフェクトだけのオーバーレイ（縦型配信用。TikTok のギフト）
│   ├── salmon-fortune-overlay/
│   │   ├── page.tsx              # シャケみくじオーバーレイ（900x240）
│   │   └── vertical/
│   │       └── page.tsx          # シャケみくじ（縦型配信用 1000x320）
│   ├── screen-stamp-overlay/
│   │   ├── page.tsx              # 画面スタンプオーバーレイ
│   │   └── vertical/
│   │       └── page.tsx          # 画面スタンプ（縦型配信用 1080x1920）
│   └── api/
│       ├── stream-data/
│       │   └── route.ts          # データ管理API
│       ├── score-display/
│       │   └── route.ts          # スコア表示（ラベル・値・取り込みでの自動更新）API
│       ├── caption/
│       │   └── route.ts          # 字幕API
│       ├── twitch/
│       │   └── route.ts          # Twitch API（フォロワー数・目標）
│       ├── tiktok/
│       │   └── route.ts          # TikTok API（フォロワー数）
│       ├── salmon/
│       │   ├── route.ts          # サーモンラン記録API
│       │   ├── sessions/
│       │   │   └── route.ts      # サーモンランのセッションAPI
│       │   ├── import/
│       │   │   └── route.ts      # リザルトの取り込みの依頼・結果API
│       │   └── review/
│       │       └── route.ts      # 振り返りAPI
│       ├── side-panel/
│       │   └── route.ts          # サイドパネル設定API
│       ├── salmon-schedule/
│       │   └── route.ts          # サーモンランのスケジュール（外部 API の中継・キャッシュ）
│       ├── telop/
│       │   └── route.ts          # 実況テロップAPI（いま出ているテロップ・プリセット）
│       ├── speech/
│       │   ├── route.ts          # 読み上げキューAPI
│       │   └── audio/
│       │       └── route.ts      # キューの1件を VOICEVOX で wav にして返す
│       ├── voice/
│       │   ├── route.ts          # 読み上げの設定API
│       │   └── speakers/
│       │       └── route.ts      # VOICEVOX の話者一覧の中継
│       ├── weapon-card/
│       │   └── route.ts          # ブキ埋めカードAPI
│       ├── clip/
│       │   └── route.ts          # Twitch のクリップの依頼・結果API
│       ├── join-queue/
│       │   └── route.ts          # 視聴者参加の受付の列API
│       ├── break/
│       │   └── route.ts          # 休憩の状態API
│       ├── salmon-fortune/
│       │   └── route.ts          # シャケみくじAPI（コメントで引く・試しに引く・いま出ているものと順番待ち・設定）
│       └── screen-stamp/
│           └── route.ts          # 画面スタンプAPI（チャットの判定・いま出ているスタンプ・設定・集計）
├── src/                           # オニオンの各層（docs/architecture.md）
│   ├── domain/
│   │   ├── break/
│   │   │   └── break.ts            # 休憩の型・定数・経過時間の表記
│   │   ├── clip/
│   │   │   └── clip.ts             # クリップの依頼の型・結果の検証
│   │   ├── followers/
│   │   │   ├── followers.ts        # 連携スクリプトから受け取るフォロワー数の型・検証
│   │   │   └── progress.ts         # フォロワーゲージに出す値（目標の決め方）
│   │   ├── fortune/
│   │   │   ├── fortune.ts          # シャケみくじの型・確率・時間の定数・読み上げの文・設定の検証
│   │   │   └── messages.ts         # シャケみくじの文章（運勢ごとに 20 本。文章を直すときはここだけ）
│   │   ├── joinQueue/
│   │   │   ├── guide.ts            # 合流のしかたの説明の定数・パスワードの検証
│   │   │   ├── hazard.ts           # 部屋の推定キケン度の計算
│   │   │   ├── messages.ts         # 受付の返信・お知らせ・配信画面の文面
│   │   │   ├── queue.ts            # 受付の列の上限と、枠ごとの集計の型・保存値の読み取り
│   │   │   └── rating.ts           # 評価の読み取り（表記ゆれの別名表）
│   │   ├── salmon/
│   │   │   ├── bosses.ts           # オオモノシャケ・潮位の定義（Python も読む。import を書かない）
│   │   │   ├── bossRanking.ts      # オオモノごとの討伐数の並べ方
│   │   │   ├── celebration.ts      # 取り込んだバイトの本日の最高記録などの判定とお祝いの文
│   │   │   ├── importRequest.ts    # リザルトの取り込みの依頼の型・定数
│   │   │   ├── importResult.ts     # 取り込みスクリプトが送る結果の型・検証
│   │   │   ├── job.ts              # バイトの記録とセッションの型・定数・入力の検証
│   │   │   ├── jobDetails.ts       # 取り込んだバイトの詳細の型・定数・検証
│   │   │   ├── playedAt.ts         # イカリング3の日時（日本時間）の読み取り
│   │   │   ├── schedule.ts         # サーモンランのスケジュールの型・変換
│   │   │   ├── weaponCard.ts       # ブキ埋めカードの保存する状態・入力の検証
│   │   │   └── weapons.ts          # サーモンランのブキ・スペシャルの定義（Python も読む。import を書かない）
│   │   ├── screenStamp/
│   │   │   └── screenStamp.ts      # 画面スタンプの型・定数・言葉の正規化と照合・設定の検証
│   │   ├── shared/
│   │   │   └── text.ts             # チャットの文字列・表示名の正規化
│   │   ├── sidePanel/
│   │   │   ├── layout.ts           # スロットの選び方・高さの目安・縦型配信用の拡大率
│   │   │   └── settings.ts         # サイドパネルのスロット定義・設定（お題を含む）の検証
│   │   ├── speech/
│   │   │   └── voice.ts            # 読み上げの型・設定の検証・クレジットの表記
│   │   ├── stream/
│   │   │   ├── caption.ts          # 字幕の型・行数と長さの上限
│   │   │   ├── effect.ts           # エフェクトの名前・検証
│   │   │   ├── importedScore.ts    # 取り込んだバイトからスコア表示の値を決める（評価・シフトのハイスコア）
│   │   │   ├── scoreDisplay.ts     # スコア表示の型・評価の表記・入力検証
│   │   │   └── settings.ts         # オーバーレイの設定（フォント・メッセージ・バーンダウン）の型・既定値・入力検証
│   │   └── telop/
│   │       └── telop.ts            # 実況テロップの型・定数・プリセットの検証
│   ├── application/
│   │   ├── break/
│   │   │   └── breakService.ts     # 休憩の開始・終了・解除忘れの知らせ
│   │   ├── clip/
│   │   │   ├── clipService.ts      # クリップの依頼・結果・期限切れ
│   │   │   └── ports.ts            # クリップの保存のポート
│   │   ├── followers/
│   │   │   ├── dto.ts              # /api/twitch・/api/tiktok の応答の型
│   │   │   └── followersService.ts # Twitch / TikTok のフォロワー数の受け取り
│   │   ├── fortune/
│   │   │   ├── dto.ts              # /api/salmon-fortune の応答の型
│   │   │   └── fortuneService.ts   # シャケみくじの抽選・順番待ち・連投の制限・設定
│   │   ├── joinQueue/
│   │   │   ├── dto.ts              # /api/join-queue の応答の型
│   │   │   └── joinQueueService.ts # 視聴者参加の受付の列（メモリだけ）・枠ごとの集計・部屋の推定キケン度・お知らせ
│   │   ├── salmon/
│   │   │   ├── celebrationService.ts # 記録したバイトのお祝い（テロップ・コメント）
│   │   │   ├── dto.ts              # /api/salmon・/api/weapon-card などの応答の型
│   │   │   ├── importService.ts    # リザルトの取り込みの依頼と、記録 → スコア表示 → お祝いの流れ
│   │   │   ├── ports.ts            # 記録・取り込みの依頼の保存、振り返りの集計、スケジュールのポート
│   │   │   ├── recordService.ts    # セッションの開始、バイトの記録・合計・討伐数の順位
│   │   │   ├── reviewService.ts    # 配信の最後に出す振り返りの集計
│   │   │   └── weaponCardService.ts # ブキ埋めカード（記録と手動分を合わせる）
│   │   ├── screenStamp/
│   │   │   ├── dto.ts              # /api/screen-stamp の応答の型
│   │   │   └── screenStampService.ts # 画面スタンプの判定・間隔の制限・配信ごとの集計・設定
│   │   ├── shared/
│   │   │   └── ports.ts            # 共通のポート（メモリの状態・設定の保存先）
│   │   ├── speech/
│   │   │   ├── dto.ts              # /api/speech の応答の型
│   │   │   ├── ports.ts            # 合成音声のポート
│   │   │   └── speechService.ts    # 読み上げキュー・設定・キューの 1 件の音声
│   │   ├── stream/
│   │   │   ├── captionService.ts   # 字幕の行の追加・消去
│   │   │   ├── dto.ts              # /api/stream-data・/api/caption の応答の型
│   │   │   ├── scoreDisplayService.ts # スコア表示の保存と、取り込みからの自動更新
│   │   │   ├── streamService.ts    # 配信画面の設定・スコア表示・エフェクトをまとめて返す
│   │   │   └── testing.ts          # テスト用の /api/stream-data の応答
│   │   └── telop/
│   │       ├── dto.ts              # /api/telop の応答の型
│   │       └── telopService.ts     # 実況テロップの表示・プリセット・チャットの書き込み待ち
│   ├── infrastructure/
│   │   ├── http/
│   │   │   └── readLimitedBytes.ts # 外部の API の応答を、上限のバイト数まで読む
│   │   ├── memory/
│   │   │   └── globalState.ts      # globalThis に置くメモリの状態（ルートをまたいで共有する）
│   │   ├── splaSchedule/
│   │   │   └── splaScheduleClient.ts # サーモンランのスケジュールの取得・キャッシュ（非公式 API）
│   │   ├── sqlite/
│   │   │   ├── appState.ts         # 1 つの値を JSON で丸ごと保存するキーバリュー（app_state）とキーの一覧
│   │   │   ├── clipRepository.ts   # クリップの依頼の保存（twitch_clips）
│   │   │   ├── connection.ts       # SQLite の接続（使うときに開く）
│   │   │   ├── migrations.ts       # 後から足した列の追加
│   │   │   ├── salmonImportRepository.ts # リザルトの取り込みの依頼の保存
│   │   │   ├── salmonJobRepository.ts # セッションとバイトの記録の保存（詳細の子テーブルを含む）
│   │   │   ├── salmonReviewQuery.ts # 振り返りの集計の SQL
│   │   │   ├── schema.ts           # テーブルの定義
│   │   │   └── transaction.ts      # 複数の書き込みを 1 つにまとめる
│   │   └── voicevox/
│   │       └── voicevoxClient.ts   # VOICEVOX との通信
│   ├── composition/
│   │   ├── container.ts            # ユースケースの組み立て（ルートはここの service を呼ぶ）
│   │   ├── state.ts                # メモリの状態の一覧
│   │   └── testing.ts              # テスト用のリセット（空の DB・メモリ）
│   └── presentation/
│       ├── api/
│       │   ├── client.ts           # 画面が読む API と応答の型の対応（ApiResponses）・getApi・pollApi（キャッシュさせない）
│       │   ├── usePolledApi.ts     # いくつかの API を定期的に読み、まとめて反映する
│       │   ├── usePolling.ts       # 表示したときと、間隔ごとに関数を呼ぶ
│       │   └── useStreamFont.ts    # 共通設定のフォント
│       ├── break/
│       │   ├── BreakControl.tsx    # 休憩の状態（useBreak）とヘッダーのボタン・帯・解除忘れの注意
│       │   └── BreakOverlay.tsx    # 休憩中オーバーレイの本体（横長 / 縦型配信用で共通）
│       ├── clip/
│       │   ├── ClipHistory.tsx     # クリップの履歴（エフェクト・クリップのカードの「履歴」）
│       │   └── EffectClipCard.tsx  # 配信中の画面のエフェクト・クリップのボタン（履歴はダイアログ）
│       ├── controlPanel/
│       │   ├── ChoiceChip.tsx      # 準備の画面の、選ぶ・切り替えるチップ
│       │   ├── compactLayout.tsx   # 幅 600px 未満のコンパクト表示（useCompact・配信中の画面の折りたたみ CompactLive・CompactRest）
│       │   ├── controlPanelContext.tsx # 画面をまたいで共有するもの（保存の状態・テロップのプリセット）
│       │   ├── ControlPanelSettings.tsx # 設定の画面（左のメニュー（600px 未満は上にセレクト）と中身・OBS のブラウザソースの一覧）
│       │   ├── ControlPanelShell.tsx # コントロールパネルの共通の外枠（ヘッダー・フェーズの切り替え・休憩・数字キー）
│       │   ├── LiveCard.tsx        # 配信中・準備の画面のカード（見出し + 右の補足）
│       │   ├── LiveDialog.tsx      # 配信中の画面のダイアログ（右上の × で閉じる）
│       │   ├── LivePage.tsx        # 配信中の画面
│       │   ├── PreparePage.tsx     # 準備の画面
│       │   ├── ReviewPage.tsx      # 振り返りの画面
│       │   ├── SectionTitle.tsx    # コントロールパネルのカードの見出し（アイコン + 文字）
│       │   ├── settingsSections.ts # 設定のメニュー
│       │   └── TimelyFixesCard.tsx # 配信中の画面の「ときどき直すもの」（スコア表示・ブキ埋めカードをダイアログで直す）
│       ├── followers/
│       │   ├── FollowerGaugeOverlay.tsx # フォロワーゲージのオーバーレイの本体（横長 / 縦型配信用・Twitch / TikTok で共通）
│       │   └── InkTankGauge.tsx    # インクタンク型フォロワーゲージ（Twitch / TikTok で色と見出しを変える）
│       ├── fortune/
│       │   ├── fortuneSound.ts     # シャケみくじの効果音の合成（Web Audio API。クライアント専用）
│       │   ├── SalmonFortuneOverlay.tsx # シャケみくじのオーバーレイの本体（横長 / 縦型配信用で共通）
│       │   ├── SalmonFortuneSettingsPanel.tsx # 設定の「シャケみくじ」（ON/OFF・効果音の音量・試しに引く）
│       │   ├── useFortuneDraws.ts  # 新しく引かれたシャケみくじを 1 回ずつ受け取る（オーバーレイと効果音で共通）
│       │   └── useFortuneSound.ts  # シャケみくじの効果音を演出に合わせて鳴らす（/voice-overlay だけで使う）
│       ├── http/
│       │   ├── parseId.ts          # URL のパラメーターの id の検証
│       │   └── readJson.ts         # ルートの JSON の受け取り（415 / 400）
│       ├── joinQueue/
│       │   ├── JoinGuideControl.tsx # 合流のしかたを出すボタンと、部屋のパスワード
│       │   ├── JoinGuideOverlay.tsx # 合流のしかたのオーバーレイ（画像は public/join-guide/）
│       │   ├── JoinHistoryCard.tsx # 振り返りの画面のこれまでの受付
│       │   ├── JoinQueueOverlay.tsx # 視聴者参加の受付のオーバーレイの本体（横長 / 縦型配信用で共通）
│       │   ├── JoinQueuePanel.tsx  # 配信中の画面の参加のカード
│       │   ├── JoinStreamerRatingCard.tsx # 準備の画面の参加型の準備（配信者の評価）
│       │   ├── panelView.fixture.ts # 手元用の受付の状態（テスト用）
│       │   ├── RatingText.tsx      # 評価と注記の表示
│       │   ├── RoomHazard.tsx      # 部屋の推定キケン度（1 行の要約と内訳）
│       │   └── useJoinQueue.ts     # 受付の手元用の状態の読み込みと操作
│       ├── launcher/
│       │   └── Launcher.tsx        # ランチャーの本体（各ページのカードと縮小プレビュー）
│       ├── salmon/
│       │   ├── BossRanking.tsx     # オオモノ討伐TOP3（サイドパネルのスロット）
│       │   ├── SalmonJobDialog.tsx # サーモンランの手入力・修正のダイアログ（支給ブキのパレットは「ブキを選ぶ」で開く）
│       │   ├── SalmonJobRow.tsx    # サーモンランの記録の行・セッションの表記（画面をまたいで共通）
│       │   ├── SalmonPastSessionsCard.tsx # 振り返りの画面の、サーモンランの振り返りの画像と過去のセッション
│       │   ├── SalmonReview.tsx    # サーモンランの振り返り（横長 / 縦長のレイアウト）
│       │   ├── SalmonReviewDownload.tsx # 振り返りを SNS 用の PNG にしてダウンロード（振り返りの画面）
│       │   ├── SalmonReviewOverlay.tsx # 振り返りのオーバーレイ（ポーリング。2 つのページで共通）
│       │   ├── SalmonRunPanel.tsx  # 配信中の画面のサーモンランのカード（取り込み・戦績・最近の記録。すべての記録はダイアログ）
│       │   ├── SalmonSchedule.tsx  # サーモンランのスケジュール（サイドパネルのスロット）
│       │   ├── SalmonStats.tsx     # サーモンランの前回・本日合計（タイトルは「本日の戦績」）
│       │   ├── StreamStartCard.tsx # 準備の画面の「今日の配信」（配信を始める = 新しいセッションを始めて配信中の画面へ）
│       │   ├── WeaponCard.tsx      # ブキ埋めカード（オーバーレイ）
│       │   ├── weaponCardImage.ts  # ブキ埋めカードの SNS 投稿用の画像（Canvas で描く。クライアント専用）
│       │   ├── WeaponCardOverlay.tsx # ブキ埋めカードのオーバーレイ（ポーリング）
│       │   ├── WeaponCardPanel.tsx # ブキ埋めカードの読み込み（useWeaponCard）・手動で埋めるダイアログの中身・振り返りの画面のカード
│       │   ├── WeaponIcon.tsx      # ブキの画像（読み込めなければブキ名）
│       │   └── WeaponPicker.tsx    # カテゴリごとのブキのパレット（記録・ブキ埋めのカードで使う）
│       ├── screenStamp/
│       │   ├── ScreenStampHistoryCard.tsx # 振り返りの画面の画面スタンプの集計
│       │   ├── ScreenStampOverlay.tsx # 画面スタンプのオーバーレイの本体（横長 / 縦型配信用で共通）
│       │   └── ScreenStampSettingsPanel.tsx # 設定の「画面スタンプ」
│       ├── shared/
│       │   ├── dateTime.ts         # 時刻・日付の表記
│       │   ├── localStorage.ts     # ローカルストレージのラッパー
│       │   ├── overlayPages.ts     # オーバーレイのページと大きさ（ランチャー・設定の OBS のブラウザソース）
│       │   └── useFitFontSize.ts   # 幅に収まるように文字を縮める
│       ├── sidePanel/
│       │   ├── ChallengeChecklistCard.tsx # 配信中の画面の本日のお題（達成のチェックだけ）
│       │   ├── ChallengeEditorCard.tsx # 準備の画面の本日のお題（追加・削除・並べ替え）
│       │   ├── ChallengeList.tsx   # 本日のお題（サイドパネルのスロット）
│       │   ├── SidePanelOverlay.tsx # サイドパネルの本体（2 つのレイアウトで共通）
│       │   ├── SidePanelSettingsPanel.tsx # 準備の画面のサイドパネルのカード（固定枠・ローテーション枠・秒数・Twitch と TikTok のフォロワー目標）
│       │   └── useSidePanelSettings.ts # サイドパネルの設定（お題を含む）の読み込み・その場で保存（最新を読み直して重ねる）
│       ├── speech/
│       │   ├── VoiceCreditOverlay.tsx # VOICEVOX のクレジットのオーバーレイの本体（横長 / 縦型配信用で共通）
│       │   ├── VoiceOverlay.tsx    # 読み上げを順に再生するオーバーレイ（音声だけ）
│       │   └── VoiceSettingsPanel.tsx # 読み上げ（VOICEVOX）の設定（設定の「読み上げ（VOICEVOX）」）
│       ├── stream/
│       │   ├── effects/
│       │   │   ├── BubbleEffect.tsx # バブルエフェクト
│       │   │   ├── FireworksEffect.css # 花火のアニメーション
│       │   │   ├── FireworksEffect.tsx # 花火エフェクト
│       │   │   ├── HeartEffect.tsx # ハートエフェクト
│       │   │   ├── ShootingStarEffect.tsx # 流れ星エフェクト（TikTok のギフト。縦も横も vmax で流す）
│       │   │   ├── SparkleEffect.tsx # スパークルエフェクト
│       │   │   └── StarEffect.tsx  # スターエフェクト
│       │   ├── BurndownChart.tsx   # バーンダウンチャート
│       │   ├── BurndownOverlay.tsx # バーンダウンのオーバーレイ（ポーリング・達成の花火）
│       │   ├── CaptionOverlay.tsx  # 字幕のオーバーレイ
│       │   ├── EffectOverlay.tsx   # エフェクトだけのオーバーレイ
│       │   ├── MessageScroller.tsx # メッセージスクロール
│       │   ├── RandomTipScroller.tsx # ランダムTips表示
│       │   ├── ScoreDisplay.tsx    # スコア表示
│       │   ├── ScoreDisplayPanel.tsx # スコア表示の読み込み（useScoreDisplay）・直すダイアログの中身・設定の自動更新のカード
│       │   ├── ScoreMessageOverlay.tsx # スコア＆メッセージのオーバーレイの本体（横長 / 縦型配信用で共通）
│       │   ├── StreamSettingsPanels.tsx # 準備の画面の流すメッセージ・バーンダウンと、設定の見た目のカード
│       │   └── useStreamSettings.ts # オーバーレイの設定の読み込み・その場で保存
│       ├── telop/
│       │   ├── TelopBar.tsx        # 配信中の画面のテロップのカード（先頭 10 個は 2 列のキー・表示中。プリセットは controlPanelContext で共有）
│       │   ├── TelopFreeInputCard.tsx # 自由入力でテロップを出すカード
│       │   ├── TelopOverlay.tsx    # 実況テロップのオーバーレイの本体（横長 / 縦型配信用で共通）
│       │   ├── TelopPanel.tsx      # 設定の「テロップのプリセット」（読み込み・保存・追加・並べ替え）
│       │   ├── TelopPresetRow.tsx  # プリセットの 1 行（つまみ・番号・文の入力欄・4 つのアイコンのトグル・削除）
│       │   └── useTelopHotkeys.ts  # テロップの数字キー（1〜9, 0）
│       └── theme/
│           └── controlPanelTheme.ts # コントロールパネルの MUI テーマ（色・角丸・文字・ボタンの高さ）
├── data/                          # SQLite・Twitch トークン（Git / Docker イメージ管理外）
├── docs/
│   ├── architecture.md           # 層のルール・設計の決めごと
│   ├── directory-structure.md    # このファイル
│   ├── features/                 # 機能ごとの仕様・設計の理由・注意点（CLAUDE.md の索引からたどる）
│   └── design/control-panel/     # コントロールパネル刷新の設計書（Claude Design の成果物。README が実装の指示）
├── public/                        # 静的アセット
│   ├── favicon.svg               # アプリのアイコン（金イクラ。コントロールパネル・ランチャーのヘッダー）
│   ├── join-guide/               # 合流のしかたの画面キャプチャ（step1〜3.png。ほかのプレイヤーの名前は塗りつぶし済み）
│   └── tips.tsv                  # Tips データ
├── tools/
│   ├── caption-stt/              # 文字起こしスクリプト（Python, README参照）
│   ├── salmon-result/            # リザルト取り込みスクリプト（Python, README参照）
│   ├── twitch-eventsub/          # Twitch連携スクリプト（Node, README参照）
│   └── tiktok-live/              # TikTok LIVE 連携・取れるイベントの下調べ（Node, README参照）
├── .github/
│   ├── workflows/
│   │   └── ci.yml                # CI/CDパイプライン
│   └── ISSUE_TEMPLATE/           # Issueテンプレート
├── **/*.test.{ts,tsx}            # テストファイル（各ファイルと同じディレクトリ）
├── vite.config.mts               # Vitest設定
├── vitest.setup.ts               # テストセットアップ
├── eslint.config.mjs             # ESLint設定（Flat Config）
├── tsconfig.json                 # TypeScript設定
├── tailwind.config.ts            # Tailwind CSS設定
├── docker-compose.yml            # Docker Compose設定
├── Dockerfile                    # Dockerイメージ定義
└── package.json                  # 依存関係とスクリプト
```
