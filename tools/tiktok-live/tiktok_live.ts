/**
 * TikTok LIVE の連携スクリプト（Issue #154）
 *
 * 非公式ライブラリ `tiktok-live-connector` で、ログインせず読むだけで自分の配信につなぎ、イベントをアプリの API に流す。
 * - コメント → `/api/speech`（初コメの「〇〇さん、いらっしゃい！」と配信者のコメント。Twitch 連携スクリプトと同じ判定）
 * - コメント → `/api/screen-stamp {action: 'chat'}`（「ナイス」など言葉だけのコメントを画面スタンプに。判定・間隔の制限はアプリ側）
 * - フォロー → `/api/telop {event: 'follow'}`（フォローのお礼。続いたフォローをまとめるのはアプリ側）
 * - ギフト → `PATCH /api/stream-data {event}`（エフェクト。ハート系は LOVE、ダイヤの合計が多ければ FIREWORKS、ほかは SPARKLE）
 * - いいね → `PATCH /api/stream-data {event: 'LOVE'}`（配信のいいねの合計が `LIKE_MILESTONE` の倍数を超えるたびに 1 回）
 *
 * TikTok には何も書き込まない（Cookie を渡さない。`sendMessage` は使わない）。
 * 視聴者の名前・コメントの本文・ユーザー ID はログに出さない。
 * Twitch と同時に配信しているので、TikTok の配信の終わりでは参加の受付・画面スタンプの集計を閉じない（このスクリプトが止まるだけ）。
 * 受け取ったイベントと送った結果は、個人の情報を除いて `data/tiktok-live-events.jsonl` に記録する（`event_log.ts`。配信の後に読んで次を決めるため）。
 */
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  type ChatSpeechContext,
  describeError,
  handleStampChat,
  parseIgnoredLogins,
  publishFollowTelop,
  publishSpeech,
  speakChatMessage,
} from '../twitch-eventsub/twitch_eventsub.ts';

import { EventLog, num } from './event_log.ts';
import { errorName, findFollowerCounts } from './tiktok_probe.ts';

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

export type StampResult = { result: string | null; stampId: string | null };

/**
 * TikTok のコメントを画面スタンプの判定に送る（Twitch 連携スクリプトの `handleStampChat` と同じ判定）。
 * ログからは視聴者の ID を除く。送ったらアプリの判定の結果（`shown` / `throttled` / `none` など）、送らなかったら null
 */
export async function sendTikTokStamp(
  data: unknown,
  stampUrl: string,
  context: ChatSpeechContext,
  fetchFn: typeof fetch = fetch,
  log: (message: string) => void = console.log,
): Promise<StampResult | null> {
  const event = toSpeechChatEvent(data);
  if (!event) return null;
  let outcome: StampResult | null = null;
  // handleStampChat は結果を返さないので、応答を覗いて結果を取る
  const capture: typeof fetch = async (input, init) => {
    const res = await fetchFn(input, init);
    try {
      const body = (await res.clone().json()) as { result?: unknown; stampId?: unknown };
      outcome = {
        result: typeof body.result === 'string' ? body.result : null,
        stampId: typeof body.stampId === 'string' ? body.stampId : null,
      };
    } catch {
      outcome = { result: null, stampId: null };
    }
    return res;
  };
  await handleStampChat(event, stampUrl, context, capture, (message: string) => {
    log(message.replace(/user_id=\S+\s*/, ''));
  });
  return outcome;
}

/** ダイヤの合計がこれ以上のギフトは花火にする */
export const GIFT_FIREWORKS_DIAMONDS = 100;

export type GiftEffect = { effect: 'LOVE' | 'SPARKLE' | 'FIREWORKS'; name: string; count: number; diamonds: number };

/** ライブラリの `gift` イベントのうち使う項目 */
interface TikTokGift {
  gift?: { name?: unknown; diamondCount?: unknown; combo?: unknown };
  repeatCount?: unknown;
  repeatEnd?: unknown;
}

const asCount = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0);

/**
 * ギフトから出すエフェクトを決める。連続で送れるギフト（`gift.combo`）は、送り終わり（`repeatEnd`）のときに 1 回だけ出す（途中は null）。
 * 名前にハートを含むもの（「ハートミー」など）は LOVE、ダイヤの合計（1 個のダイヤ × 個数）が `GIFT_FIREWORKS_DIAMONDS` 以上なら FIREWORKS、ほかは SPARKLE
 */
export function giftEffect(data: unknown): GiftEffect | null {
  if (!data || typeof data !== 'object') return null;
  const gift = data as TikTokGift;
  if (gift.gift?.combo === true && !gift.repeatEnd) return null;
  const name = asString(gift.gift?.name);
  const count = Math.max(1, asCount(gift.repeatCount));
  const diamonds = asCount(gift.gift?.diamondCount) * count;
  const effect = /heart|ハート/i.test(name) ? 'LOVE' : diamonds >= GIFT_FIREWORKS_DIAMONDS ? 'FIREWORKS' : 'SPARKLE';
  return { effect, name, count, diamonds };
}

/** いいねの合計がこの数の倍数を超えるたびにエフェクトを出す（1 回のいいねごとに出すと多すぎる。2026-12-15 の配信は 103 分で 588 件） */
export const LIKE_MILESTONE = 100;

/** いいねの節目に出すエフェクト（TikTok のいいねはハートなので） */
export const LIKE_EFFECT = 'LOVE';

/**
 * いいねの合計の節目を数える。`like` イベントはいいねを何件かまとめて（15 件ずつなど）、配信のいいねの合計（`total`）と一緒に届く。
 * 合計が無いときは受け取った件数を足して数える。途中から起動したときに、それまでの合計で節目を出さないよう、最初のイベントは届いた件数の分だけを数える
 */
export class LikeMilestones {
  private total: number | null = null;
  private step: number;

  constructor(step: number = LIKE_MILESTONE) {
    this.step = step;
  }

  /** 節目を超えたらその数（200 など。一度に 2 つ超えても大きいほうを 1 回）、超えなければ null */
  receive(data: unknown): number | null {
    if (!data || typeof data !== 'object') return null;
    const like = data as Record<string, unknown>;
    const count = asCount(num(like.likeCount ?? like.count) ?? 0);
    const reported = num(like.totalLikeCount ?? like.total);
    const total = reported ?? (this.total ?? 0) + count;
    // 前回より減っていたら（別の配信になったなど）数え直す
    const previous = this.total !== null && this.total <= total ? this.total : Math.max(0, total - count);
    this.total = total;
    const reached = Math.floor(total / this.step);
    return reached > Math.floor(previous / this.step) ? reached * this.step : null;
  }
}

/** エフェクトを出す（コントロールパネルのボタンと同じ `PATCH /api/stream-data {event}`） */
export async function publishEffect(streamDataUrl: string, effect: string, fetchFn: typeof fetch = fetch): Promise<void> {
  const res = await fetchFn(streamDataUrl, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ event: effect }),
  });
  if (!res.ok) throw new Error(`${streamDataUrl} への送信に失敗しました: ${res.status}`);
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
  const stampUrl = new URL('/api/screen-stamp', appUrl).toString();
  const streamDataUrl = new URL('/api/stream-data', appUrl).toString();
  const log = (message: string) => console.log(`[tiktok] ${message}`);
  const warnings = new WarnOnce(log);
  const eventLogPath =
    process.env.TIKTOK_EVENT_LOG === 'off'
      ? null
      : resolve(process.env.TIKTOK_EVENT_LOG || resolve(dirname(fileURLToPath(import.meta.url)), '../../data/tiktok-live-events.jsonl'));
  const eventLog = new EventLog(eventLogPath, log);
  eventLog.write({ type: 'start' });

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
  const counts = { chats: 0, greetings: 0, ownMessages: 0, stamps: 0, follows: 0, gifts: 0, likes: 0, likeEffects: 0 };
  const stop = async (code: number): Promise<void> => {
    if (stopping) return;
    stopping = true;
    eventLog.write({ type: 'stop', ...counts });
    log(
      `まとめ: コメント ${counts.chats} 件 / 挨拶の読み上げ ${counts.greetings} 件 / 配信者のコメントの読み上げ ${counts.ownMessages} 件 / 画面スタンプ ${counts.stamps} 件 / フォロー ${counts.follows} 件 / ギフト ${counts.gifts} 件 / いいね ${counts.likes} 件（エフェクト ${counts.likeEffects} 回）`,
    );
    try {
      await connection.disconnect();
    } catch {
      // 終わるところなので無視する
    }
    process.exit(code);
  };

  // 受け取ったイベントはすべて記録する（決めた項目だけ。どのイベントが来るかも調べるため）
  for (const name of Object.values(WebcastEvent) as string[]) {
    connection.on(name as never, ((data: unknown) => eventLog.event(name, data)) as never);
  }
  connection.on(WebcastEvent.CHAT, (data: unknown) => {
    counts.chats += 1;
    const kind = toSpeechChatEvent(data)?.chatter_user_id === TIKTOK_ANCHOR_ID ? 'own' : 'greeting';
    const send = async (text: string) => {
      const delivered = await publishSpeech(speechUrl, text);
      if (delivered) counts[kind === 'own' ? 'ownMessages' : 'greetings'] += 1;
      eventLog.write({ type: 'speech', kind, delivered });
      return delivered;
    };
    speakTikTokChat(data, speechContext, send).then(
      () => warnings.ok('speech'),
      (error) => {
        eventLog.write({ type: 'speech', kind, error: errorName(error) });
        warnings.warn('speech', `警告: 読み上げを送れませんでした: ${describeError(error)}`);
      },
    );
    sendTikTokStamp(data, stampUrl, speechContext, fetch, log).then(
      (outcome) => {
        if (outcome) eventLog.write({ type: 'stamp', ...outcome });
        if (outcome?.result === 'shown') counts.stamps += 1;
        warnings.ok('stamp');
      },
      (error) => {
        eventLog.write({ type: 'stamp', error: errorName(error) });
        warnings.warn('stamp', `警告: 画面スタンプを送れませんでした: ${describeError(error)}`);
      },
    );
  });
  connection.on(WebcastEvent.FOLLOW, () => {
    counts.follows += 1;
    log('フォローを受け取りました');
    publishFollowTelop(telopUrl).then(
      () => {
        eventLog.write({ type: 'followTelop', ok: true });
        warnings.ok('follow');
      },
      (error) => {
        eventLog.write({ type: 'followTelop', ok: false, error: errorName(error) });
        warnings.warn('follow', `警告: フォローのお礼を出せませんでした: ${describeError(error)}`);
      },
    );
  });
  connection.on(WebcastEvent.GIFT, (data: unknown) => {
    const gift = giftEffect(data);
    if (!gift) return;
    counts.gifts += 1;
    // ギフトの名前・ダイヤ数は視聴者の情報ではないので出す（エフェクトの決め方を見直すため）
    log(`ギフト「${gift.name}」x${gift.count}（${gift.diamonds} ダイヤ）→ ${gift.effect}`);
    publishEffect(streamDataUrl, gift.effect).then(
      () => {
        eventLog.write({ type: 'giftEffect', ok: true, ...gift });
        warnings.ok('gift');
      },
      (error) => {
        eventLog.write({ type: 'giftEffect', ok: false, ...gift, error: errorName(error) });
        warnings.warn('gift', `警告: ギフトのエフェクトを出せませんでした: ${describeError(error)}`);
      },
    );
  });
  const likeMilestones = new LikeMilestones();
  connection.on(WebcastEvent.LIKE, (data: unknown) => {
    const like = data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
    counts.likes += asCount(num(like.likeCount ?? like.count) ?? 0);
    const milestone = likeMilestones.receive(data);
    if (milestone === null) return;
    counts.likeEffects += 1;
    log(`いいねが ${milestone} 件を超えました → ${LIKE_EFFECT}`);
    publishEffect(streamDataUrl, LIKE_EFFECT).then(
      () => {
        eventLog.write({ type: 'likeEffect', ok: true, milestone, effect: LIKE_EFFECT });
        warnings.ok('like');
      },
      (error) => {
        eventLog.write({ type: 'likeEffect', ok: false, milestone, effect: LIKE_EFFECT, error: errorName(error) });
        warnings.warn('like', `警告: いいねのエフェクトを出せませんでした: ${describeError(error)}`);
      },
    );
  });
  connection.on(WebcastEvent.STREAM_END, () => {
    log('TikTok の配信が終わりました');
    void stop(0);
  });
  connection.on(ControlEvent.CONNECTED, () => {
    connected = true;
    warnings.ok('offline');
    // 配信を始めた時点のフォロワー数（フォロワーゲージの初期値に使えるか）
    const followerCount = num(findFollowerCounts(connection.roomInfo)[0]?.value);
    eventLog.write({ type: 'connected', followerCount });
    log(`つながりました${followerCount === null ? '' : `（フォロワー ${followerCount} 人）`}`);
  });
  connection.on(ControlEvent.DISCONNECTED, () => {
    if (stopping) return;
    eventLog.write({ type: 'disconnected' });
    log(`切断されました。${RECONNECT_DELAY_MS / 1000} 秒後につなぎ直します`);
    scheduleConnect(RECONNECT_DELAY_MS);
  });
  connection.on(ControlEvent.ERROR, (error: unknown) => {
    // ライブラリのエラーは `{info, exception}` で届く。配信していないときは connect の失敗として知らせるので出さない
    const inner = (error as { exception?: unknown })?.exception ?? error;
    if (inner instanceof UserOfflineError) return;
    eventLog.write({ type: 'error', error: errorName(inner) });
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
      eventLog.write({ type: 'connectFailed', error: errorName(error) });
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
