/**
 * TikTok LIVE の連携スクリプト（Issue #154）
 *
 * 非公式ライブラリ `tiktok-live-connector` で、ログインせず読むだけで自分の配信につなぎ、イベントをアプリの API に流す。
 * - コメント → `/api/speech`（初コメの「〇〇さん、いらっしゃい！」と配信者のコメント。Twitch 連携スクリプトと同じ判定）
 * - コメント → `/api/screen-stamp {action: 'chat'}`（「ナイス」など言葉だけのコメントを画面スタンプに。判定・間隔の制限はアプリ側）
 * - コメント → `/api/join-queue`（`!参加` / `!取消`。判定は Twitch と同じ。TikTok には返信できないので、結果を読み上げで知らせる）
 * - コメント → `/api/salmon-fortune {action: 'draw'}`（「おみくじ」など。判定は Twitch と同じ。抽選・読み上げはアプリ側）
 * - コメントの削除（`imDelete`）→ `/api/join-queue` と `/api/salmon-fortune` に `{action: 'removeMessage' | 'removeUser'}`（並んだ人を列から外す・引いたおみくじを取り消す）
 * - フォロー → `/api/telop {event: 'follow'}`（フォローのお礼。続いたフォローをまとめるのはアプリ側）
 * - フォロワー数（接続時の部屋の情報と、フォローで届く総数）→ `/api/tiktok`（TikTok のフォロワーゲージ）
 * - ギフト → `PATCH /api/stream-data {event}`（エフェクト。ダイヤの合計が多ければ FIREWORKS、ハート系は LOVE、ほかは SHOOTING_STAR）
 *   と `/api/speech`（「〇〇さん、ハートミーありがとう！」のお礼）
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
  type FortuneOutcome,
  handleFortuneCommand,
  handleStampChat,
  parseIgnoredLogins,
  parseJoinCommand,
  publishFollowTelop,
  publishSpeech,
  removeFortune,
  speakChatMessage,
  speakableName,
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
  common?: { msgId?: unknown };
}

const asString = (value: unknown): string => (typeof value === 'string' ? value : '');

/** TikTok のメッセージ ID（数字の文字列か数）に `tiktok:` を付ける。無ければ空 */
const tiktokMessageId = (value: unknown): string =>
  (typeof value === 'string' && value !== '') || typeof value === 'number' ? `${TIKTOK_USER_PREFIX}${value}` : '';

/**
 * TikTok のコメントを、Twitch 連携スクリプトの読み上げの判定（`chatToSpeech`）が読む形に置き換える。
 * ユーザー ID には `tiktok:` を付け、配信者自身は `TIKTOK_ANCHOR_ID` にする。ID が無ければ null
 */
export function toSpeechChatEvent(data: unknown): Record<string, unknown> | null {
  if (!data || typeof data !== 'object') return null;
  const chat = data as TikTokChat;
  const isAnchor = chat.userIdentity?.isAnchor === true;
  const id = asString(chat.user?.id);
  // '0' は protobuf の int64 の既定値（ID が無い）。そのまま使うと別の人どうしが同じ人になる
  if (!isAnchor && (id === '' || id === '0')) return null;
  return {
    chatter_user_id: isAnchor ? TIKTOK_ANCHOR_ID : `${TIKTOK_USER_PREFIX}${id}`,
    // 表示名が整えると空になるときに呼ぶ名前（TikTok の @ID。英数字）。読み上げないアカウントの照合にも使う
    chatter_user_login: asString(chat.user?.displayId),
    chatter_user_name: asString(chat.user?.nickname),
    message: { text: asString(chat.content) },
    // 参加の受付で、削除されたコメント（`imDelete`）と照合する。Twitch のメッセージ ID と重ならないよう `tiktok:` を付ける
    message_id: tiktokMessageId(chat.common?.msgId),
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

/**
 * TikTok のコメントでシャケみくじを引く（判定は Twitch 連携スクリプトの `handleFortuneCommand`。配信者自身も引ける）。
 * 視聴者の ID をログに出さないよう、ログは呼ぶ側で出す。引くコメントでなければ null
 */
export async function sendTikTokFortune(
  data: unknown,
  fortuneUrl: string,
  context: ChatSpeechContext,
  fetchFn: typeof fetch = fetch,
): Promise<FortuneOutcome | null> {
  const event = toSpeechChatEvent(data);
  return event ? handleFortuneCommand(event, fortuneUrl, context, fetchFn, () => {}) : null;
}

export type JoinOutcome = { kind: 'join' | 'cancel'; result: string; position: number | null; userId: string; name: string };

/**
 * TikTok のコメントの `!参加` / `!取消` を参加の受付に送る（判定は Twitch 連携スクリプトの `parseJoinCommand`。配信者自身は送らない）。
 * 送ったらアプリの結果（`joined` / `updated` / `cancelled` / `full` / `closed` など）、送らなかったら null
 */
export async function sendTikTokJoin(
  data: unknown,
  joinUrl: string,
  context: ChatSpeechContext,
  fetchFn: typeof fetch = fetch,
  now: () => number = Date.now,
): Promise<JoinOutcome | null> {
  const event = toSpeechChatEvent(data);
  if (!event) return null;
  const command = parseJoinCommand(event, context);
  if (!command) return null;
  const userId = event.chatter_user_id as string;
  const name = (event.chatter_user_name as string) || (event.chatter_user_login as string);
  // アプリはメッセージ ID を必須にしている。届かなかったときは削除と照合できない ID にする
  const messageId = (event.message_id as string) || `${userId}:${now()}`;
  const body = command.kind === 'join'
    ? { action: 'join', userId, userName: name, messageId, args: command.args, attached: command.attached }
    : { action: 'cancel', userId };
  const res = await fetchFn(joinUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`${joinUrl} への送信に失敗しました: ${res.status}`);
  const { result, position } = (await res.json()) as { result?: unknown; position?: unknown };
  return {
    kind: command.kind,
    result: typeof result === 'string' ? result : 'unknown',
    position: typeof position === 'number' ? position : null,
    userId,
    name,
  };
}

/**
 * 参加の受付の結果を知らせる読み上げの文（TikTok には返信できないので、Twitch の返信の代わり）。知らせないものは null。
 * 名前は挨拶と同じく `speakableName` で整える。評価・書き方は読まない（配信画面に出ている）
 */
export function joinSpeechText(outcome: JoinOutcome): string | null {
  const name = speakableName(outcome.name);
  const who = name ? `${name}さん、` : '';
  switch (outcome.result) {
    case 'joined':
    case 'updated':
      return outcome.position === null ? `${who}受付しました。` : `${who}受付しました。${outcome.position}番目です。`;
    case 'cancelled':
      return `${who}受付を取り消しました。`;
    case 'full':
      return `${who}ごめんなさい。受付がいっぱいです。`;
    default:
      return null;
  }
}

/** 同じ人の同じ知らせは、この間はくり返し読み上げない（`!参加` の連投で何度も鳴らさない） */
export const JOIN_SPEECH_REPEAT_MS = 5 * 60_000;

/** 読み上げを、同じ人・同じ文ごとに `windowMs` の間だけ抑える（参加の受付の知らせ・ギフトのお礼） */
export class SpeechThrottle {
  private last = new Map<string, number>();
  private windowMs: number;
  private now: () => number;

  constructor(windowMs: number, now: () => number = Date.now) {
    this.windowMs = windowMs;
    this.now = now;
  }

  /** 読み上げてよければ記録して、送れなかったときに記録を戻す関数を返す。抑えるときは null */
  tryAcquire(userId: string, text: string): (() => void) | null {
    const now = this.now();
    for (const [key, at] of this.last) if (now - at >= this.windowMs) this.last.delete(key);
    const key = `${userId}\n${text}`;
    if (this.last.has(key)) return null;
    this.last.set(key, now);
    return () => this.last.delete(key);
  }
}

/** コメントの削除（`imDelete`）を、参加の受付から外す・シャケみくじを取り消す依頼にする（メッセージの削除はそのコメント、ユーザーの削除はその人） */
export function deleteRequests(data: unknown): Record<string, string>[] {
  if (!data || typeof data !== 'object') return [];
  const d = data as { deleteMsgIds?: unknown; deleteUserIds?: unknown };
  const list = (value: unknown) => (Array.isArray(value) ? value : []).map(tiktokMessageId).filter((id) => id !== '');
  return [
    ...list(d.deleteMsgIds).map((messageId) => ({ action: 'removeMessage', messageId })),
    ...list(d.deleteUserIds).map((userId) => ({ action: 'removeUser', userId })),
  ];
}

/** ダイヤの合計がこれ以上のギフトは花火にする */
export const GIFT_FIREWORKS_DIAMONDS = 100;

export type GiftEffect = { effect: 'LOVE' | 'SHOOTING_STAR' | 'FIREWORKS'; name: string; count: number; diamonds: number };

/** ライブラリの `gift` イベントのうち使う項目 */
interface TikTokGift {
  gift?: { name?: unknown; diamondCount?: unknown; combo?: unknown; type?: unknown };
  repeatCount?: unknown;
  repeatEnd?: unknown;
  user?: { id?: unknown; nickname?: unknown; displayId?: unknown };
}

const asCount = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0);

/**
 * 連続で送れるギフトで、まだ送っている途中か。ライブラリの README のとおり、送り終わり（`repeatEnd`）が届くのは `gift.type` が 1 のギフトだけ。
 * `combo` が true でも type が 1 でないもの（Hand Heart は type 2）は送り終わりが届かないので待たない。type が無いときだけ `combo` で判定する
 */
const isStreakInProgress = (gift: TikTokGift): boolean => {
  const streakable = typeof gift.gift?.type === 'number' ? gift.gift.type === 1 : gift.gift?.combo === true;
  return streakable && !gift.repeatEnd;
};

/**
 * ギフトから出すエフェクトを決める。連続で送れるギフトは、送り終わり（`repeatEnd`）のときに 1 回だけ出す（途中は null）。
 * ダイヤの合計（1 個のダイヤ × 個数）が `GIFT_FIREWORKS_DIAMONDS` 以上なら FIREWORKS（名前にハートを含む大きなギフトも）、
 * 名前にハートを含むもの（「ハートミー」など）は LOVE、ほかは SHOOTING_STAR
 */
export function giftEffect(data: unknown): GiftEffect | null {
  if (!data || typeof data !== 'object') return null;
  const gift = data as TikTokGift;
  if (isStreakInProgress(gift)) return null;
  const name = asString(gift.gift?.name);
  const count = Math.max(1, asCount(gift.repeatCount));
  const diamonds = asCount(gift.gift?.diamondCount) * count;
  const effect = diamonds >= GIFT_FIREWORKS_DIAMONDS ? 'FIREWORKS' : /heart|ハート/i.test(name) ? 'LOVE' : 'SHOOTING_STAR';
  return { effect, name, count, diamonds };
}

/**
 * ギフトの名前（英語で届く）の読み。VOICEVOX は英語の名前をそのままでは読めないので決めておく。キーは小文字。
 * 表に無いギフトは「ギフト」と読む（イベントの記録の `giftThanks` の `known: false` を見て足していく）
 */
export const GIFT_SPEECH_NAMES: Record<string, string> = {
  'heart me': 'ハートミー',
  gg: 'ジージー',
  'nice to meet u': 'ナイストゥーミーチュー',
  'popular vote': 'ポピュラーボート',
  'hand heart': 'ハンドハート',
  rose: 'バラ',
};

/** 表に無いギフトの読み */
export const UNKNOWN_GIFT_SPEECH_NAME = 'ギフト';

/** 同じ人の同じお礼は、この間はくり返さない（1 個ずつイベントが届くギフトを続けて送られたとき） */
export const GIFT_SPEECH_REPEAT_MS = 10_000;

export type GiftThanks = { text: string; userId: string; known: boolean };

/**
 * ギフトのお礼の読み上げの文（「〇〇さん、ハートミーありがとう！」。2 個以上なら「バラ5個」）。
 * 名前は挨拶と同じく `speakableName` で整え、空なら @ID で呼び、それも空なら名前なしにする。読み上げないアカウントからのギフトは null。
 * `userId` は続けて送られたときに抑えるためのもの（ログには出さない）
 */
export function giftThanks(data: unknown, gift: GiftEffect, context: ChatSpeechContext): GiftThanks | null {
  if (!data || typeof data !== 'object') return null;
  const user = (data as TikTokGift).user;
  const login = asString(user?.displayId);
  if (context.ignoredLogins.has(login.toLowerCase())) return null;
  const name = speakableName(asString(user?.nickname)) || speakableName(login);
  const reading = GIFT_SPEECH_NAMES[gift.name.trim().toLowerCase()];
  const giftName = `${reading ?? UNKNOWN_GIFT_SPEECH_NAME}${gift.count > 1 ? `${gift.count}個` : ''}`;
  const id = asString(user?.id);
  return {
    text: `${name ? `${name}さん、` : ''}${giftName}ありがとう！`,
    userId: id !== '' && id !== '0' ? `${TIKTOK_USER_PREFIX}${id}` : name,
    known: reading !== undefined,
  };
}

/**
 * いいねの合計がこの数の倍数を超えるたびにエフェクトを出す（1 回のいいねごとに出すと多すぎる）。
 * 100 では 2 時間の配信で 3 回しか出ないことがあったので 30 にした（2026-12-29 の配信は約 144 分で 338 件）
 */
export const LIKE_MILESTONE = 30;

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

/** フォロワー数を送り直す間隔。アプリを再起動してもゲージが戻るように、手元の値を送るだけ（TikTok には問い合わせない） */
export const FOLLOWERS_RESEND_MS = 60_000;

/** アプリに送るフォロワー数。まだ分からなければ followerTotal は null */
export type FollowerState = { followerTotal: number | null; lastFollowAt: number | null };

/**
 * つながったときの部屋の情報（`roomInfo`）の数にする。つなぎ直すたびに取り直されるので、切断中の増減もここで直る。
 * 取れなければ前の値のまま
 */
export function followersOnConnect(state: FollowerState, roomInfo: unknown): FollowerState {
  const followerTotal = num(findFollowerCounts(roomInfo)[0]?.value);
  return followerTotal === null ? state : { ...state, followerTotal };
}

/**
 * フォローで届いた総数（`followCount`）にする。1 回のフォローで 2 人増えていることもある（2026-12-16 の配信で 146 → 148）ので足し算はしない。
 * 総数が無い（0 は protobuf の既定値）ときだけ、前の値に 1 を足す
 */
export function followersOnFollow(state: FollowerState, data: unknown, now: number): FollowerState {
  const reported = num((data as { followCount?: unknown } | null | undefined)?.followCount);
  const followerTotal = reported || (state.followerTotal === null ? null : state.followerTotal + 1);
  return { followerTotal, lastFollowAt: now };
}

/** フォロワー数をアプリに送る（TikTok のフォロワーゲージ）。まだ分からなければ送らずに false */
export async function publishFollowers(tiktokUrl: string, state: FollowerState, fetchFn: typeof fetch = fetch): Promise<boolean> {
  if (state.followerTotal === null) return false;
  const res = await fetchFn(tiktokUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(state),
  });
  if (!res.ok) throw new Error(`${tiktokUrl} への送信に失敗しました: ${res.status}`);
  return true;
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
  const joinUrl = new URL('/api/join-queue', appUrl).toString();
  const fortuneUrl = new URL('/api/salmon-fortune', appUrl).toString();
  const tiktokUrl = new URL('/api/tiktok', appUrl).toString();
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
  const counts = { chats: 0, greetings: 0, ownMessages: 0, stamps: 0, follows: 0, gifts: 0, giftThanks: 0, likes: 0, likeEffects: 0, joins: 0, fortunes: 0 };
  const stop = async (code: number): Promise<void> => {
    if (stopping) return;
    stopping = true;
    eventLog.write({ type: 'stop', ...counts });
    log(
      `まとめ: コメント ${counts.chats} 件 / 挨拶の読み上げ ${counts.greetings} 件 / 配信者のコメントの読み上げ ${counts.ownMessages} 件 / 画面スタンプ ${counts.stamps} 件 / フォロー ${counts.follows} 件 / ギフト ${counts.gifts} 件（お礼の読み上げ ${counts.giftThanks} 件） / いいね ${counts.likes} 件（エフェクト ${counts.likeEffects} 回） / 参加の受付 ${counts.joins} 件 / シャケみくじ ${counts.fortunes} 回`,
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
  connection.on(WebcastEvent.CHAT, (data: unknown) => {
    sendTikTokFortune(data, fortuneUrl, speechContext).then(
      (outcome) => {
        warnings.ok('fortune');
        if (!outcome) return;
        if (outcome.result === 'queued') counts.fortunes += 1;
        // 視聴者の ID・名前は出さない
        log(`シャケみくじ → ${outcome.result}${outcome.fortune ? ` ${outcome.fortune}` : ''}`);
        eventLog.write({ type: 'fortune', result: outcome.result, fortune: outcome.fortune });
      },
      (error) => {
        eventLog.write({ type: 'fortune', error: errorName(error) });
        warnings.warn('fortune', `警告: シャケみくじに送れませんでした: ${describeError(error)}`);
      },
    );
  });
  const joinSpeech = new SpeechThrottle(JOIN_SPEECH_REPEAT_MS);
  connection.on(WebcastEvent.CHAT, (data: unknown) => {
    sendTikTokJoin(data, joinUrl, speechContext).then(
      async (outcome) => {
        warnings.ok('join');
        if (!outcome) return;
        counts.joins += 1;
        // 視聴者の ID・名前は出さない
        log(`参加受付: ${outcome.kind} → ${outcome.result}`);
        const text = joinSpeechText(outcome);
        const release = text ? joinSpeech.tryAcquire(outcome.userId, text) : null;
        let spoken = false;
        if (text && release) {
          spoken = await publishSpeech(speechUrl, text).catch(() => false);
          if (!spoken) release();
        }
        eventLog.write({ type: 'join', kind: outcome.kind, result: outcome.result, position: outcome.position, spoken });
      },
      (error) => {
        eventLog.write({ type: 'join', error: errorName(error) });
        warnings.warn('join', `警告: 参加受付に送れませんでした: ${describeError(error)}`);
      },
    );
  });
  connection.on(WebcastEvent.IM_DELETE, (data: unknown) => {
    for (const body of deleteRequests(data)) {
      fetch(joinUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
        .then(async (res) => {
          if (!res.ok) throw new Error(`${joinUrl} への送信に失敗しました: ${res.status}`);
          const { removed } = (await res.json()) as { removed?: boolean };
          log(`参加受付: ${body.action === 'removeUser' ? 'ユーザーのコメントの削除' : 'コメントの削除'} → ${removed ? 'removed' : 'notInQueue'}`);
          eventLog.write({ type: 'joinRemove', action: body.action, removed: removed === true });
        })
        .catch((error) => {
          eventLog.write({ type: 'joinRemove', action: body.action, error: errorName(error) });
          warnings.warn('join', `警告: 参加受付に削除を送れませんでした: ${describeError(error)}`);
        });
      removeFortune(body, fortuneUrl).then(
        (removed) => {
          if (removed) log('シャケみくじ: コメントの削除で取り消しました');
          eventLog.write({ type: 'fortuneRemove', action: body.action, removed });
        },
        (error) => {
          eventLog.write({ type: 'fortuneRemove', action: body.action, error: errorName(error) });
          warnings.warn('fortune', `警告: シャケみくじに削除を送れませんでした: ${describeError(error)}`);
        },
      );
    }
  });
  // フォロワーゲージの数。`record` は、送った結果をイベントの記録に残すか（送り直しは残さない）
  let followers: FollowerState = { followerTotal: null, lastFollowAt: null };
  const sendFollowers = (record: boolean) => {
    const { followerTotal } = followers;
    publishFollowers(tiktokUrl, followers).then(
      (sent) => {
        if (record && sent) eventLog.write({ type: 'followerGauge', ok: true, followerTotal });
        if (sent) warnings.ok('followers');
      },
      (error) => {
        if (record) eventLog.write({ type: 'followerGauge', ok: false, followerTotal, error: errorName(error) });
        warnings.warn('followers', `警告: フォロワー数を送れませんでした: ${describeError(error)}`);
      },
    );
  };
  setInterval(() => sendFollowers(false), FOLLOWERS_RESEND_MS);
  connection.on(WebcastEvent.FOLLOW, (data: unknown) => {
    followers = followersOnFollow(followers, data, Date.now());
    sendFollowers(true);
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
  const giftSpeech = new SpeechThrottle(GIFT_SPEECH_REPEAT_MS);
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
    const thanks = giftThanks(data, gift, speechContext);
    if (!thanks) return;
    const release = giftSpeech.tryAcquire(thanks.userId, thanks.text);
    if (!release) return;
    // 送った人の名前は出さない（ギフトの名前と、読みが表にあったかだけ）
    publishSpeech(speechUrl, thanks.text).then(
      (delivered) => {
        if (delivered) counts.giftThanks += 1;
        else release();
        log(`ギフト「${gift.name}」のお礼 → ${delivered ? '読み上げに送りました' : '読み上げが無効です'}${thanks.known ? '' : '（読みが未登録なので「ギフト」と読みます）'}`);
        eventLog.write({ type: 'giftThanks', name: gift.name, known: thanks.known, delivered });
        warnings.ok('giftThanks');
      },
      (error) => {
        release();
        eventLog.write({ type: 'giftThanks', name: gift.name, known: thanks.known, error: errorName(error) });
        warnings.warn('giftThanks', `警告: ギフトのお礼を読み上げに送れませんでした: ${describeError(error)}`);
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
    // 配信を始めた時点のフォロワー数（フォロワーゲージの初期値）
    const followerCount = num(findFollowerCounts(connection.roomInfo)[0]?.value);
    eventLog.write({ type: 'connected', followerCount });
    log(`つながりました${followerCount === null ? '（フォロワー数は取れませんでした）' : `（フォロワー ${followerCount} 人）`}`);
    followers = followersOnConnect(followers, connection.roomInfo);
    sendFollowers(true);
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
