/**
 * TikTok LIVE の連携スクリプト（Issue #154）
 *
 * 非公式ライブラリ `tiktok-live-connector` で、ログインせず読むだけで自分の配信につなぎ、イベントをアプリの API に流す。
 * - コメント → `/api/speech`（初コメの「〇〇さん、いらっしゃい！」と配信者のコメント。Twitch 連携スクリプトと同じ判定）
 * - フォロー → `/api/telop {event: 'follow'}`（フォローのお礼。続いたフォローをまとめるのはアプリ側）
 *
 * TikTok には何も書き込まない（Cookie を渡さない。`sendMessage` は使わない）。
 * 視聴者の名前・コメントの本文・ユーザー ID はログに出さない。
 * Twitch と同時に配信しているので、TikTok の配信の終わりでは参加の受付・画面スタンプの集計を閉じない（このスクリプトが止まるだけ）。
 */
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  type ChatSpeechContext,
  describeError,
  parseIgnoredLogins,
  publishFollowTelop,
  publishSpeech,
  speakChatMessage,
} from '../twitch-eventsub/twitch_eventsub.ts';

/** 切断されたときに、つなぎ直すまでの時間 */
export const RECONNECT_DELAY_MS = 10_000;
/** 起動したときに配信していなければ、配信が始まるまでこの間隔でつなぎ直す */
export const OFFLINE_RETRY_MS = 30_000;
/** Twitch のユーザー ID と区別するための接頭辞 */
export const TIKTOK_USER_PREFIX = 'tiktok:';
/** 配信者自身を表す ID（視聴者の ID は `tiktok:` + 数字なので重ならない） */
export const TIKTOK_ANCHOR_ID = `${TIKTOK_USER_PREFIX}anchor`;

/** ライブラリの `chat` イベントのうち使う項目 */
interface TikTokChat {
  user?: { id?: unknown; nickname?: unknown; displayId?: unknown };
  content?: unknown;
  userIdentity?: { isAnchor?: unknown };
}

const asString = (value: unknown): string => (typeof value === 'string' ? value : '');

/**
 * TikTok のコメントを、Twitch 連携スクリプトの読み上げの判定（`chatToSpeech`）が読む形に置き換える。
 * ユーザー ID には `tiktok:` を付け、配信者自身は `TIKTOK_ANCHOR_ID` にする。ID が無ければ null
 */
export function toSpeechChatEvent(data: unknown): Record<string, unknown> | null {
  if (!data || typeof data !== 'object') return null;
  const chat = data as TikTokChat;
  const isAnchor = chat.userIdentity?.isAnchor === true;
  const id = asString(chat.user?.id);
  if (!isAnchor && id === '') return null;
  return {
    chatter_user_id: isAnchor ? TIKTOK_ANCHOR_ID : `${TIKTOK_USER_PREFIX}${id}`,
    // 表示名が整えると空になるときに呼ぶ名前（TikTok の @ID。英数字）。読み上げないアカウントの照合にも使う
    chatter_user_login: asString(chat.user?.displayId),
    chatter_user_name: asString(chat.user?.nickname),
    message: { text: asString(chat.content) },
  };
}

/** TikTok のコメントを読み上げキューに送る（読み上げない・送れなかったものは何もしない。挨拶済みの扱いは Twitch と同じ） */
export async function speakTikTokChat(
  data: unknown,
  context: ChatSpeechContext,
  send: (text: string) => Promise<boolean>,
): Promise<void> {
  const event = toSpeechChatEvent(data);
  if (!event) return;
  await speakChatMessage(event, context, send);
}

/** 同じ警告を続けて出さない（Next.js が止まっている間、コメントのたびに同じ警告を出さない） */
export class WarnOnce {
  private warned = new Set<string>();
  private log: (message: string) => void;

  constructor(log: (message: string) => void) {
    this.log = log;
  }

  warn(key: string, message: string): void {
    if (this.warned.has(key)) return;
    this.warned.add(key);
    this.log(message);
  }

  ok(key: string): void {
    this.warned.delete(key);
  }
}

async function main(): Promise<void> {
  const username = process.env.TIKTOK_USERNAME?.trim();
  if (!username) {
    console.error('[tiktok] TIKTOK_USERNAME（配信する TikTok のユーザー名）を .env.local に設定してください');
    process.exit(1);
  }
  const signApiKey = process.env.TIKTOK_SIGN_API_KEY?.trim() || undefined;
  const appUrl = process.env.TIKTOK_APP_URL ?? 'http://localhost:3000';
  const speechUrl = new URL('/api/speech', appUrl).toString();
  const telopUrl = new URL('/api/telop', appUrl).toString();
  const log = (message: string) => console.log(`[tiktok] ${message}`);
  const warnings = new WarnOnce(log);

  // 依存はこのディレクトリにだけ入れる（アプリ本体・CI のテストでは読み込まない）
  const { TikTokLiveConnection, WebcastEvent, ControlEvent, UserOfflineError } = await import('tiktok-live-connector');

  const speechContext: ChatSpeechContext = {
    broadcasterId: TIKTOK_ANCHOR_ID,
    // 挨拶済みの視聴者（スクリプトの起動中だけメモリに持つ。保存しない）
    greeted: new Set(),
    ignoredLogins: parseIgnoredLogins(process.env.TIKTOK_SPEECH_IGNORE),
  };
  const connection = new TikTokLiveConnection(username, signApiKey ? { signApiKey } : {});
  let stopping = false;
  let connected = false;
  // つなぎ直しの予約は 1 つだけ（切断のイベントと connect の失敗が重なっても二重につながない）
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  const scheduleConnect = (delayMs: number) => {
    if (stopping || retryTimer) return;
    retryTimer = setTimeout(() => {
      retryTimer = null;
      void connect();
    }, delayMs);
  };

  // 止まるときに出す件数（名前・本文は数えるだけで残さない）
  const counts = { chats: 0, greetings: 0, ownMessages: 0, follows: 0 };
  const stop = async (code: number): Promise<void> => {
    if (stopping) return;
    stopping = true;
    log(
      `まとめ: コメント ${counts.chats} 件 / 挨拶の読み上げ ${counts.greetings} 件 / 配信者のコメントの読み上げ ${counts.ownMessages} 件 / フォロー ${counts.follows} 件`,
    );
    try {
      await connection.disconnect();
    } catch {
      // 終わるところなので無視する
    }
    process.exit(code);
  };

  connection.on(WebcastEvent.CHAT, (data: unknown) => {
    counts.chats += 1;
    const isAnchor = toSpeechChatEvent(data)?.chatter_user_id === TIKTOK_ANCHOR_ID;
    const send = async (text: string) => {
      const delivered = await publishSpeech(speechUrl, text);
      if (delivered) counts[isAnchor ? 'ownMessages' : 'greetings'] += 1;
      return delivered;
    };
    speakTikTokChat(data, speechContext, send).then(
      () => warnings.ok('speech'),
      (error) => warnings.warn('speech', `警告: 読み上げを送れませんでした: ${describeError(error)}`),
    );
  });
  connection.on(WebcastEvent.FOLLOW, () => {
    counts.follows += 1;
    log('フォローを受け取りました');
    publishFollowTelop(telopUrl).then(
      () => warnings.ok('follow'),
      (error) => warnings.warn('follow', `警告: フォローのお礼を出せませんでした: ${describeError(error)}`),
    );
  });
  connection.on(WebcastEvent.STREAM_END, () => {
    log('TikTok の配信が終わりました');
    void stop(0);
  });
  connection.on(ControlEvent.CONNECTED, () => {
    connected = true;
    warnings.ok('offline');
    log('つながりました');
  });
  connection.on(ControlEvent.DISCONNECTED, () => {
    if (stopping) return;
    log(`切断されました。${RECONNECT_DELAY_MS / 1000} 秒後につなぎ直します`);
    scheduleConnect(RECONNECT_DELAY_MS);
  });
  connection.on(ControlEvent.ERROR, (error: unknown) => {
    // ライブラリのエラーは `{info, exception}` で届く。配信していないときは connect の失敗として知らせるので出さない
    const inner = (error as { exception?: unknown })?.exception ?? error;
    if (inner instanceof UserOfflineError) return;
    log(`エラー: ${describeError(inner)}`);
  });

  const connect = async (): Promise<void> => {
    if (stopping) return;
    try {
      await connection.connect();
    } catch (error) {
      if (!connected && error instanceof UserOfflineError) {
        warnings.warn('offline', `配信していないようです。${OFFLINE_RETRY_MS / 1000} 秒ごとにつなぎ直します`);
        scheduleConnect(OFFLINE_RETRY_MS);
        return;
      }
      log(`つなげませんでした: ${describeError(error)}。${RECONNECT_DELAY_MS / 1000} 秒後につなぎ直します`);
      scheduleConnect(RECONNECT_DELAY_MS);
    }
  };

  process.on('SIGINT', () => void stop(0));
  process.on('SIGTERM', () => void stop(0));

  log(`@${username} の配信につなぎます（読むだけ。Ctrl+C で終わる）`);
  await connect();
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  void main();
}
