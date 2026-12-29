/**
 * Twitch のフォロワー数とフォロワー目標を EventSub WebSocket で受信し、/api/twitch へ送信する常駐スクリプト。
 * チャットも受信し、初めてコメントした視聴者への挨拶と配信者自身のコメントを /api/speech（読み上げキュー）へ送る。
 * /api/clip に届いたクリップの依頼（声・ボタン）を受けて、クリップを作る。
 * /api/telop の「コメント」付きのテロップを、配信者のコメントとしてチャットに書き込む。
 * チャットの !参加 / !取消 を /api/join-queue（視聴者参加の受付）に送り、受付の結果を返信する。
 *
 *   pnpm twitch    # リポジトリのルートで起動（README.md 参照）
 *
 * Node 24 の型除去でそのまま実行するため、enum やコンストラクタ引数プロパティなど
 * 型除去できない TypeScript 構文は使わないこと。
 */
import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SCOPES = ['moderator:read:followers', 'channel:read:goals', 'user:read:chat', 'clips:edit', 'user:write:chat'];
export const EVENTSUB_URL = 'wss://eventsub.wss.twitch.tv/ws';
const ID_URL = 'https://id.twitch.tv/oauth2';
const HELIX_URL = 'https://api.twitch.tv/helix';

// unfollow はイベントが無いため、定期的に総数を取り直す（Next.js 再起動でインメモリの値が消えた場合の再送も兼ねる）
const RESYNC_INTERVAL_MS = 60_000;
// クリップの依頼を確認する間隔（言ってからクリップになるまでの遅れを小さくする）
const CLIP_POLL_INTERVAL_MS = 1_000;
// テロップのコメントの書き込み待ちを確認する間隔（アプリは 3 秒拾われなければテロップ側で読み上げる）
const CHAT_POST_POLL_INTERVAL_MS = 1_000;
// 参加受付の返信を抑える間隔（同じ人へ・チャンネル全体）。抑えている間は返さない（配信画面に書き方を出している）
export const JOIN_REPLY_USER_INTERVAL_MS = 5 * 60_000;
export const JOIN_REPLY_GLOBAL_INTERVAL_MS = 15_000;
// EventSub の通知の重複を除く期間。これより古い通知は捨てる（再送・再接続で古いものが届いたとき）
export const NOTIFICATION_MAX_AGE_MS = 10 * 60_000;
const INITIAL_RECONNECT_DELAY_MS = 1_000;
const MAX_RECONNECT_DELAY_MS = 60_000;
// keepalive_timeout_seconds を過ぎてもメッセージが来なければ切断とみなす（ネットワーク遅延分の猶予）
const KEEPALIVE_MARGIN_MS = 5_000;

const DEFAULT_TOKEN_PATH = resolve(dirname(fileURLToPath(import.meta.url)), '../../data/twitch-token.json');

type FetchFn = typeof fetch;
type SleepFn = (ms: number) => Promise<void>;

const defaultSleep: SleepFn = (ms) => new Promise((r) => setTimeout(r, ms));

export interface Token {
  accessToken: string;
  refreshToken: string;
}

export interface DeviceCode {
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  interval: number;
  expiresIn: number;
}

export interface GoalState {
  current: number;
  target: number;
}

export interface TwitchState {
  followerTotal: number;
  goal: GoalState | null;
  lastFollowAt: number | null;
}

interface TokenResponse {
  access_token: string;
  refresh_token: string;
}

const toToken = (json: TokenResponse): Token => ({ accessToken: json.access_token, refreshToken: json.refresh_token });

/** ログ用のエラーの説明。fetch の通信の失敗は message が「fetch failed」だけなので、cause（ENOTFOUND など）も付ける */
export function describeError(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const cause = error.cause;
  if (cause instanceof Error) {
    const code = (cause as Error & { code?: unknown }).code;
    return `${error.message}（${typeof code === 'string' ? `${code}: ` : ''}${cause.message}）`;
  }
  return error.message;
}

// ---- OAuth (Device Code Flow) ----

export async function requestDeviceCode(clientId: string, fetchFn: FetchFn = fetch): Promise<DeviceCode> {
  const res = await fetchFn(`${ID_URL}/device`, {
    method: 'POST',
    body: new URLSearchParams({ client_id: clientId, scopes: SCOPES.join(' ') }),
  });
  if (!res.ok) throw new Error(`デバイスコードの取得に失敗しました: ${res.status} ${await res.text()}`);
  const json = await res.json();
  return {
    deviceCode: json.device_code,
    userCode: json.user_code,
    verificationUri: json.verification_uri,
    interval: json.interval,
    expiresIn: json.expires_in,
  };
}

export async function pollDeviceToken(
  clientId: string,
  code: DeviceCode,
  fetchFn: FetchFn = fetch,
  sleep: SleepFn = defaultSleep,
): Promise<Token> {
  let interval = code.interval;
  for (let elapsed = 0; elapsed < code.expiresIn; elapsed += interval) {
    await sleep(interval * 1000);
    const res = await fetchFn(`${ID_URL}/token`, {
      method: 'POST',
      body: new URLSearchParams({
        client_id: clientId,
        scopes: SCOPES.join(' '),
        device_code: code.deviceCode,
        grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
      }),
    });
    if (res.ok) return toToken(await res.json());
    const { message } = await res.json().catch(() => ({ message: undefined }));
    if (message === 'authorization_pending') continue;
    if (message === 'slow_down') {
      interval += 5;
      continue;
    }
    throw new Error(`認可に失敗しました: ${res.status} ${message ?? ''}`);
  }
  throw new Error('認可の有効期限が切れました。もう一度起動してください');
}

export async function refreshAccessToken(clientId: string, refreshToken: string, fetchFn: FetchFn = fetch): Promise<Token> {
  // Public クライアントなので client_secret は送らない
  const res = await fetchFn(`${ID_URL}/token`, {
    method: 'POST',
    body: new URLSearchParams({ client_id: clientId, grant_type: 'refresh_token', refresh_token: refreshToken }),
  });
  if (!res.ok) throw new Error(`トークンの更新に失敗しました: ${res.status} ${await res.text()}`);
  return toToken(await res.json());
}

export async function validateToken(
  accessToken: string,
  fetchFn: FetchFn = fetch,
): Promise<{ userId: string; login: string; scopes: string[] } | null> {
  const res = await fetchFn(`${ID_URL}/validate`, { headers: { Authorization: `OAuth ${accessToken}` } });
  if (res.status === 401) return null;
  if (!res.ok) throw new Error(`トークンの検証に失敗しました: ${res.status} ${await res.text()}`);
  const json = await res.json();
  return { userId: json.user_id, login: json.login, scopes: json.scopes ?? [] };
}

export async function loadToken(path: string): Promise<Token | null> {
  try {
    const json = JSON.parse(await readFile(path, 'utf8'));
    return typeof json.accessToken === 'string' && typeof json.refreshToken === 'string' ? json : null;
  } catch {
    return null;
  }
}

export async function saveToken(path: string, token: Token): Promise<void> {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  await writeFile(path, JSON.stringify(token, null, 2), { mode: 0o600 });
  // mode は新規作成時にしか効かないため、既存ファイルの権限も絞る
  await chmod(path, 0o600);
}

// ---- Helix API ----

export class HelixError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** 再試行で直る失敗か（通信断・5xx・429）。スコープ不足などそれ以外の 4xx は再試行しても直らない */
export const isRetryable = (error: unknown): boolean =>
  !(error instanceof HelixError) || error.status === 429 || error.status >= 500;

interface TwitchClientOptions {
  clientId: string;
  tokenPath: string;
  fetchFn?: FetchFn;
  sleep?: SleepFn;
  log?: (message: string) => void;
}

export class TwitchClient {
  userId = '';
  private clientId: string;
  private tokenPath: string;
  private fetchFn: FetchFn;
  private sleep: SleepFn;
  private log: (message: string) => void;
  private token: Token | null = null;
  // Public クライアントのリフレッシュトークンは使い捨てなので、同時に401が返っても更新は1回にまとめる
  private refreshing: Promise<void> | null = null;

  constructor(options: TwitchClientOptions) {
    this.clientId = options.clientId;
    this.tokenPath = options.tokenPath;
    this.fetchFn = options.fetchFn ?? fetch;
    this.sleep = options.sleep ?? defaultSleep;
    this.log = options.log ?? console.log;
  }

  async authenticate(): Promise<void> {
    this.token = await loadToken(this.tokenPath);
    if (this.token) {
      let info = await validateToken(this.token.accessToken, this.fetchFn);
      if (!info) {
        try {
          await this.refreshAndSave();
          info = await validateToken(this.token.accessToken, this.fetchFn);
        } catch (error) {
          this.log(`保存済みトークンを更新できませんでした: ${describeError(error)}`);
        }
      }
      const scopes = info?.scopes ?? [];
      if (info && SCOPES.every((scope) => scopes.includes(scope))) {
        this.userId = info.userId;
        this.log(`${info.login} として認証しました`);
        return;
      }
    }
    await this.runDeviceFlow();
  }

  async helix(path: string, init: RequestInit = {}): Promise<Response> {
    let res = await this.fetchFn(`${HELIX_URL}${path}`, this.withAuth(init));
    if (res.status === 401) {
      await this.refresh();
      res = await this.fetchFn(`${HELIX_URL}${path}`, this.withAuth(init));
    }
    if (!res.ok) throw new HelixError(res.status, `Helix ${init.method ?? 'GET'} ${path} が失敗しました: ${res.status} ${await res.text()}`);
    return res;
  }

  async getFollowerTotal(): Promise<number> {
    const res = await this.helix(`/channels/followers?broadcaster_id=${this.userId}&first=1`);
    return (await res.json()).total;
  }

  async getFollowerGoal(): Promise<GoalState | null> {
    const res = await this.helix(`/goals?broadcaster_id=${this.userId}`);
    const goal = ((await res.json()).data as GoalEvent[]).find((g) => g.type === 'follower');
    return goal ? { current: goal.current_amount, target: goal.target_amount } : null;
  }

  /** 配信のクリップを作る（直前の場面）。配信していないときなどは HelixError */
  async createClip(): Promise<Clip> {
    const res = await this.helix(`/clips?broadcaster_id=${this.userId}`, { method: 'POST' });
    const clip = (await res.json()).data?.[0];
    if (typeof clip?.id !== 'string' || typeof clip?.edit_url !== 'string') throw new Error('クリップの作成結果を読めませんでした');
    return { clipId: clip.id, editUrl: clip.edit_url };
  }

  /** 配信者としてチャットに書き込む（replyParentId があればそのメッセージへの返信）。Twitch に弾かれたとき（AutoMod など）はエラー */
  async sendChatMessage(message: string, replyParentId?: string): Promise<void> {
    const res = await this.helix('/chat/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        broadcaster_id: this.userId,
        sender_id: this.userId,
        message,
        ...(replyParentId ? { reply_parent_message_id: replyParentId } : {}),
      }),
    });
    const result = (await res.json()).data?.[0];
    if (result?.is_sent !== true) throw new Error(`チャットに書き込めませんでした: ${result?.drop_reason?.message ?? '理由不明'}`);
  }

  async subscribeAll(sessionId: string): Promise<void> {
    const subscriptions = [
      { type: 'channel.follow', version: '2', condition: { broadcaster_user_id: this.userId, moderator_user_id: this.userId } },
      { type: 'channel.goal.begin', version: '1', condition: { broadcaster_user_id: this.userId } },
      { type: 'channel.goal.progress', version: '1', condition: { broadcaster_user_id: this.userId } },
      { type: 'channel.goal.end', version: '1', condition: { broadcaster_user_id: this.userId } },
      // 自分のチャンネルのチャットを、自分のアカウントとして読む（下の 3 つも user:read:chat で購読できる）
      { type: 'channel.chat.message', version: '1', condition: { broadcaster_user_id: this.userId, user_id: this.userId } },
      // 参加受付: メッセージの削除・BAN / タイムアウトで列から外す。チャットの全消去はログだけ
      { type: 'channel.chat.message_delete', version: '1', condition: { broadcaster_user_id: this.userId, user_id: this.userId } },
      { type: 'channel.chat.clear_user_messages', version: '1', condition: { broadcaster_user_id: this.userId, user_id: this.userId } },
      { type: 'channel.chat.clear', version: '1', condition: { broadcaster_user_id: this.userId, user_id: this.userId } },
      // 配信の終了で受付の列を消す（スコープ不要）
      { type: 'stream.offline', version: '1', condition: { broadcaster_user_id: this.userId } },
    ];
    for (const sub of subscriptions) {
      await this.helix('/eventsub/subscriptions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...sub, transport: { method: 'websocket', session_id: sessionId } }),
      });
    }
    this.log(`EventSub を購読しました (${subscriptions.map((s) => s.type).join(', ')})`);
  }

  private withAuth(init: RequestInit): RequestInit {
    return {
      ...init,
      headers: { ...init.headers, Authorization: `Bearer ${this.token?.accessToken}`, 'Client-Id': this.clientId },
    };
  }

  private refresh(): Promise<void> {
    this.refreshing ??= this.refreshAndSave()
      .catch((error) => {
        this.log(`トークンを更新できませんでした: ${describeError(error)}`);
        return this.runDeviceFlow();
      })
      .finally(() => {
        this.refreshing = null;
      });
    return this.refreshing;
  }

  private async refreshAndSave(): Promise<void> {
    if (!this.token) throw new Error('トークンがありません');
    this.token = await refreshAccessToken(this.clientId, this.token.refreshToken, this.fetchFn);
    await saveToken(this.tokenPath, this.token);
  }

  private async runDeviceFlow(): Promise<void> {
    const code = await requestDeviceCode(this.clientId, this.fetchFn);
    this.log(`ブラウザで ${code.verificationUri} を開き、コード ${code.userCode} を確認して承認してください`);
    this.token = await pollDeviceToken(this.clientId, code, this.fetchFn, this.sleep);
    await saveToken(this.tokenPath, this.token);
    const info = await validateToken(this.token.accessToken, this.fetchFn);
    if (!info) throw new Error('取得したトークンが無効です');
    this.userId = info.userId;
    this.log(`${info.login} として認証しました`);
  }
}

// ---- EventSub ----

interface GoalEvent {
  type: string;
  current_amount: number;
  target_amount: number;
}

/** EventSub の通知を状態に反映する。フォロワー名は保持しない */
export function applyNotification(state: TwitchState, type: string, event: unknown, now: number): TwitchState {
  if (type === 'channel.follow') {
    // 通知に総数は含まれない。直後の Helix は反映が遅れることがあるため加算し、定期同期で補正する
    return { ...state, followerTotal: state.followerTotal + 1, lastFollowAt: now };
  }
  const goal = event as GoalEvent;
  if (goal.type !== 'follower') return state;
  if (type === 'channel.goal.begin' || type === 'channel.goal.progress') {
    return { ...state, goal: { current: goal.current_amount, target: goal.target_amount } };
  }
  if (type === 'channel.goal.end') {
    return { ...state, goal: null };
  }
  return state;
}

export interface SocketLike {
  onmessage: ((event: MessageEvent) => void) | null;
  onclose: ((event: CloseEvent) => void) | null;
  close(): void;
}

interface EventSubHandlers {
  onWelcome: (sessionId: string) => Promise<void>;
  onNotification: (type: string, event: unknown) => void;
  onError: (error: Error) => void;
  // 切れたあと新しいセッションで購読し直した（切れていた間のイベントは再送されない）。session_reconnect では呼ばない
  onResubscribed?: () => void;
}

interface EventSubMessage {
  metadata: { message_type: string; subscription_type?: string; message_id?: string; message_timestamp?: string };
  payload: {
    session?: { id: string; keepalive_timeout_seconds: number; reconnect_url: string };
    event?: unknown;
    subscription?: { type: string; status: string };
  };
}

/** EventSub の通知の重複を除く（metadata.message_id）。NOTIFICATION_MAX_AGE_MS より古い通知も捨てる */
export class NotificationDeduper {
  private seen = new Map<string, number>();
  private now: () => number;

  constructor(now: () => number = Date.now) {
    this.now = now;
  }

  /** 処理してよい通知なら true（記録する）。重複・古い通知は false */
  accept(messageId: string | undefined, timestamp: string | undefined): boolean {
    const now = this.now();
    for (const [id, at] of this.seen) if (now - at >= NOTIFICATION_MAX_AGE_MS) this.seen.delete(id);
    const sentAt = timestamp === undefined ? NaN : Date.parse(timestamp);
    if (!Number.isNaN(sentAt) && now - sentAt >= NOTIFICATION_MAX_AGE_MS) return false;
    if (!messageId) return true;
    if (this.seen.has(messageId)) return false;
    this.seen.set(messageId, now);
    return true;
  }
}

export class EventSubConnection {
  private handlers: EventSubHandlers;
  private createSocket: (url: string) => SocketLike;
  private log: (message: string) => void;
  private socket: SocketLike | null = null;
  // session_reconnect で接続中の新しいソケット。welcome を受けたら socket と入れ替える
  private pending: SocketLike | null = null;
  private keepaliveTimer: ReturnType<typeof setTimeout> | null = null;
  private keepaliveMs = 0;
  private reconnectDelay = INITIAL_RECONNECT_DELAY_MS;
  private stopped = false;
  // 一度でも購読できたか（2 回目以降の購読は、切れたあとの購読し直し）
  private subscribedOnce = false;
  private deduper: NotificationDeduper;

  constructor(
    handlers: EventSubHandlers,
    createSocket: (url: string) => SocketLike = (url) => new WebSocket(url),
    log = console.log,
    deduper = new NotificationDeduper(),
  ) {
    this.handlers = handlers;
    this.createSocket = createSocket;
    this.log = log;
    this.deduper = deduper;
  }

  start(): void {
    this.stopped = false;
    this.socket = this.open(EVENTSUB_URL);
  }

  stop(): void {
    this.stopped = true;
    this.clearKeepalive();
    this.socket?.close();
    this.pending?.close();
    this.socket = null;
    this.pending = null;
  }

  private open(url: string): SocketLike {
    const socket = this.createSocket(url);
    socket.onmessage = (event) => {
      if (socket !== this.socket && socket !== this.pending) return;
      try {
        this.handleMessage(socket, JSON.parse(String(event.data)) as EventSubMessage);
      } catch (error) {
        this.log(`EventSub のメッセージを処理できませんでした: ${describeError(error)}`);
      }
    };
    socket.onclose = () => {
      if (socket === this.pending) this.pending = null;
      if (socket !== this.socket || this.stopped) return;
      this.log('EventSub の接続が切れました。再接続します');
      this.restart();
    };
    return socket;
  }

  private handleMessage(socket: SocketLike, message: EventSubMessage): void {
    if (socket === this.socket) this.resetKeepalive();
    const { metadata, payload } = message;
    switch (metadata.message_type) {
      case 'session_welcome': {
        const session = payload.session!;
        this.keepaliveMs = session.keepalive_timeout_seconds * 1000 + KEEPALIVE_MARGIN_MS;
        if (socket === this.pending) {
          // 再接続先では購読が引き継がれるので、旧接続を閉じるだけでよい
          const previous = this.socket;
          this.socket = socket;
          this.pending = null;
          previous?.close();
        } else {
          this.handlers.onWelcome(session.id).then(
            () => {
              this.reconnectDelay = INITIAL_RECONNECT_DELAY_MS;
              if (this.subscribedOnce) this.handlers.onResubscribed?.();
              this.subscribedOnce = true;
            },
            (error: Error) => {
              if (!isRetryable(error)) return this.handlers.onError(error);
              if (socket !== this.socket) return;
              this.log(`購読に失敗しました。再接続します: ${error.message}`);
              this.restart();
            },
          );
        }
        this.resetKeepalive();
        break;
      }
      case 'notification':
        if (!this.deduper.accept(metadata.message_id, metadata.message_timestamp)) break;
        this.handlers.onNotification(metadata.subscription_type ?? '', payload.event);
        break;
      case 'session_reconnect':
        this.pending?.close();
        this.pending = this.open(payload.session!.reconnect_url);
        break;
      case 'revocation':
        this.handlers.onError(new Error(`購読が取り消されました: ${payload.subscription?.type} (${payload.subscription?.status})`));
        break;
    }
  }

  private resetKeepalive(): void {
    this.clearKeepalive();
    if (this.keepaliveMs === 0 || this.stopped) return;
    this.keepaliveTimer = setTimeout(() => {
      this.log('EventSub の keepalive が途絶えました。再接続します');
      this.restart();
    }, this.keepaliveMs);
  }

  private clearKeepalive(): void {
    if (this.keepaliveTimer) clearTimeout(this.keepaliveTimer);
    this.keepaliveTimer = null;
  }

  /** 新しいセッションで接続し直す（購読もやり直しになる） */
  private restart(): void {
    this.clearKeepalive();
    this.keepaliveMs = 0;
    const previous = this.socket;
    const pending = this.pending;
    this.socket = null;
    this.pending = null;
    previous?.close();
    pending?.close();
    const delay = this.reconnectDelay;
    this.reconnectDelay = Math.min(delay * 2, MAX_RECONNECT_DELAY_MS);
    setTimeout(() => {
      if (!this.stopped && !this.socket) this.socket = this.open(EVENTSUB_URL);
    }, delay);
  }
}

// ---- チャットの読み上げ ----

interface ChatMessageEvent {
  chatter_user_id?: string;
  chatter_user_login?: string;
  chatter_user_name?: string;
  message_id?: string;
  // fragments は本文を text・エモート・メンションなどに分けたもの
  message?: { text?: string; fragments?: { type?: string; text?: string }[] };
  // 共有チャット（Shared Chat）で、ほかのチャンネルから届いたメッセージなら、そのチャンネルの ID
  source_broadcaster_user_id?: string | null;
}

export interface ChatSpeechContext {
  broadcasterId: string;
  // 挨拶済みの視聴者のユーザー ID（スクリプトの起動中だけメモリに持つ。保存しない）
  greeted: Set<string>;
  // 読み上げないアカウント（Nightbot などのボット）のログイン名。小文字
  ignoredLogins: Set<string>;
  // 読み上げない自分のコメント（読み上げない設定のテロップを書き込んだもの）。戻ってきたら 1 回だけ外す
  mutedOwnMessages?: MutedOwnMessages;
}

// 読み上げない自分のコメントを覚えておく時間（書き込んだコメントが EventSub で戻ってこなかったときに、後の同じコメントまで読まなくならないように）
const MUTED_OWN_MESSAGE_TTL_MS = 30_000;

/** 読み上げない自分のコメント。本文は chatToSpeech と同じく NFKC・空白をそろえて比べる */
export class MutedOwnMessages {
  private entries: { text: string; until: number }[] = [];
  private now: () => number;

  constructor(now: () => number = Date.now) {
    this.now = now;
  }

  /** 登録して、取り消す関数を返す（書き込めなかったときに使う） */
  add(text: string): () => void {
    const entry = { text: normalizeChatText(text), until: this.now() + MUTED_OWN_MESSAGE_TTL_MS };
    this.entries.push(entry);
    return () => {
      this.entries = this.entries.filter((e) => e !== entry);
    };
  }

  /** 登録されていれば 1 件外して true。返信は先頭に「@相手 」が付いて戻ってくることがあるので、外したものとも比べる */
  consume(text: string): boolean {
    const now = this.now();
    this.entries = this.entries.filter((e) => e.until > now);
    const normalized = normalizeChatText(text);
    const candidates = [normalized, normalized.replace(/^@\S+\s+/, '')];
    const index = this.entries.findIndex((e) => candidates.includes(e.text));
    if (index < 0) return false;
    this.entries.splice(index, 1);
    return true;
  }
}

const normalizeChatText = (text: string) => text.normalize('NFKC').replace(/\s+/g, ' ').trim();

const MAX_CHAT_SPEECH_LENGTH = 100;
// 挨拶で読み上げる名前の長さ。表示名を文のようにして読ませる悪用を防ぐため短く切る
const MAX_SPOKEN_NAME_LENGTH = 20;
// URL らしいものを含むコメントは読まない（読み上げても聞き取れず、意図しないサイト名を読ませないため）。全角は NFKC で半角にしてから判定する
const URL_PATTERN = /https?:\/\/|www\.|\b[\w-]+\.(?:com|net|org|jp|tv|gg|io|ly|me|co|dev|app|xyz|info|link|live|be)\b/i;

// 文字（コードポイント）単位で切る。UTF-16 で切ると絵文字が途中で切れて文字化けするため
const truncate = (text: string, max: number) => Array.from(text).slice(0, max).join('');

/**
 * 挨拶で読み上げる名前に整える。全角・半角をそろえ、制御文字や書式文字を除き、同じ文字が 3 つ以上続くところは 2 つに縮め
 * （「ーーーー…」で長く鳴らすなどの悪用を防ぐ）、20 文字までに切る
 */
export function speakableName(name: string): string {
  const cleaned = name
    .normalize('NFKC')
    .replace(/[\p{Cc}\p{Cf}]/gu, '')
    .replace(/(.)\1{2,}/gu, '$1$1')
    .replace(/\s+/g, ' ')
    .trim();
  return truncate(cleaned, MAX_SPOKEN_NAME_LENGTH);
}

/** 環境変数（カンマ区切りのログイン名）から、読み上げないアカウントの一覧を作る */
export const parseIgnoredLogins = (value: string | undefined): Set<string> =>
  new Set((value ?? '').split(',').map((login) => login.trim().toLowerCase()).filter((login) => login !== ''));

/**
 * チャットのメッセージから、読み上げる文を決める。読み上げないものは null。
 * - 配信者自身: コメント本文（`!` で始まるコマンドと URL を含むものは読まない。全角も半角にそろえてから判定する）
 * - 視聴者: 起動中に初めてコメントしたときだけ「〇〇さん、いらっしゃい！」（本文は読まない。名前は speakableName で整える）。
 *   挨拶した人は context.greeted に加える
 */
export function chatToSpeech(event: unknown, context: ChatSpeechContext): string | null {
  const chat = (event ?? {}) as ChatMessageEvent;
  const userId = chat.chatter_user_id;
  if (!userId) return null;
  // 共有チャットで、ほかのチャンネルから届いたものは読まない
  if (chat.source_broadcaster_user_id && chat.source_broadcaster_user_id !== context.broadcasterId) return null;

  if (userId === context.broadcasterId) {
    const text = normalizeChatText(chat.message?.text ?? '');
    if (text === '' || text.startsWith('!') || URL_PATTERN.test(text)) return null;
    if (context.mutedOwnMessages?.consume(text)) return null;
    return truncate(text, MAX_CHAT_SPEECH_LENGTH);
  }

  if (context.ignoredLogins.has((chat.chatter_user_login ?? '').toLowerCase()) || context.greeted.has(userId)) return null;
  // 表示名が整えると空になる（記号や制御文字だけなど）ときは、ログイン名（英数字）で呼ぶ
  const name = speakableName(chat.chatter_user_name ?? '') || speakableName(chat.chatter_user_login ?? '');
  if (name === '') return null;
  context.greeted.add(userId);
  return `${name}さん、いらっしゃい！`;
}

/** 読み上げキューに送る。アプリ側で読み上げが無効（409）なら送らなかったものとして false */
export async function publishSpeech(speechUrl: string, text: string, fetchFn: FetchFn = fetch): Promise<boolean> {
  const res = await fetchFn(speechUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  });
  if (res.status === 409) return false;
  if (!res.ok) throw new Error(`${speechUrl} への送信に失敗しました: ${res.status}`);
  return true;
}

/**
 * チャットのメッセージを読み上げキューに送る。視聴者への挨拶を送れなかったとき（読み上げが無効・送信に失敗）は、
 * 挨拶済みから外して次のコメントでもう一度挨拶する（読み上げを途中で有効にしても、その前にコメントした人を取りこぼさない）
 */
export async function speakChatMessage(event: unknown, context: ChatSpeechContext, send: (text: string) => Promise<boolean>): Promise<void> {
  const userId = ((event ?? {}) as ChatMessageEvent).chatter_user_id ?? '';
  const greetedBefore = context.greeted.has(userId);
  const text = chatToSpeech(event, context);
  if (!text) return;
  // 送信中に同じ人がまたコメントしても二重に挨拶しないよう、挨拶済みには先に入れておき、送れなかったら外す
  const isGreeting = !greetedBefore && context.greeted.has(userId);
  let delivered = false;
  try {
    delivered = await send(text);
  } finally {
    if (isGreeting && !delivered) context.greeted.delete(userId);
  }
}

// ---- 視聴者参加の受付 ----

// ゼロ幅文字・方向制御文字（見た目を偽装するのに使われる）
const INVISIBLE_PATTERN = /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;
// 「!参加でんせつ820」のように続けて書いてもよい（空白の有無は attached で伝え、アプリが評価として読めないものは無視する）
const JOIN_PATTERN = /^!参加(\s*)([\s\S]*)$/;
const CANCEL_PATTERN = /^!取消(?:\s|$)/;
// アプリに送る引数の長さ（アプリは 20 文字を超えたら読まない。送る量だけ抑える）
const MAX_JOIN_ARGS_LENGTH = 50;

// attached: 「!参加」の直後に空白が無く続けて書いた（「!参加したい」のような雑談かもしれない）
export type JoinCommand = { kind: 'join'; args: string; attached: boolean } | { kind: 'cancel' };

interface JoinCommandContext {
  broadcasterId: string;
  ignoredLogins: Set<string>;
}

/**
 * チャットのメッセージから !参加 / !取消 を読む。本文は fragments の text だけ（エモート・メンションは使わない）を、
 * NFKC（全角の「！」も半角に）とゼロ幅・方向制御文字の除去をしてから見る。
 * 配信者自身（返信のループを防ぐ）・共有チャットのほかのチャンネル・ボットの発言は null
 */
export function parseJoinCommand(event: unknown, context: JoinCommandContext): JoinCommand | null {
  const chat = (event ?? {}) as ChatMessageEvent;
  if (!chat.chatter_user_id || chat.chatter_user_id === context.broadcasterId) return null;
  if (chat.source_broadcaster_user_id && chat.source_broadcaster_user_id !== context.broadcasterId) return null;
  if (context.ignoredLogins.has((chat.chatter_user_login ?? '').toLowerCase())) return null;
  const fragments = chat.message?.fragments;
  const raw = fragments ? fragments.filter((f) => f.type === 'text').map((f) => f.text ?? '').join('') : (chat.message?.text ?? '');
  const text = raw.normalize('NFKC').replace(INVISIBLE_PATTERN, '').trim();
  if (CANCEL_PATTERN.test(text)) return { kind: 'cancel' };
  const join = JOIN_PATTERN.exec(text);
  if (!join) return null;
  const args = truncate(join[2].trim(), MAX_JOIN_ARGS_LENGTH);
  return { kind: 'join', args, attached: join[1] === '' && args !== '' };
}

/** 返信を抑える。同じ人へは 5 分、チャンネル全体では 15 秒に 1 回まで（同じ文面の連投は Twitch に捨てられることもある） */
export class ReplyThrottle {
  private lastByUser = new Map<string, number>();
  private lastAny = -Infinity;
  private now: () => number;

  constructor(now: () => number = Date.now) {
    this.now = now;
  }

  /** 返してよければ記録して、書き込めなかったときに記録を戻す関数を返す。抑えるときは null */
  tryAcquire(userId: string): (() => void) | null {
    const now = this.now();
    if (now - this.lastAny < JOIN_REPLY_GLOBAL_INTERVAL_MS) return null;
    // 期限の過ぎた記録は消す（長い配信で増え続けないように）
    for (const [id, at] of this.lastByUser) if (now - at >= JOIN_REPLY_USER_INTERVAL_MS) this.lastByUser.delete(id);
    if (this.lastByUser.has(userId)) return null;
    const previousAny = this.lastAny;
    this.lastAny = now;
    this.lastByUser.set(userId, now);
    return () => {
      this.lastAny = previousAny;
      this.lastByUser.delete(userId);
    };
  }
}

interface JoinHandlerOptions {
  joinUrl: string;
  context: JoinCommandContext;
  throttle: ReplyThrottle;
  sendReply: (text: string, replyParentId: string) => Promise<void>;
  // 返信は読み上げない（初めてのコメントの挨拶と二重に鳴らさない）
  mutedOwnMessages?: MutedOwnMessages;
  fetchFn?: FetchFn;
  log?: (message: string) => void;
}

/**
 * !参加 / !取消 を /api/join-queue に送り、返信の文面が返ってきたら（抑えていなければ）そのメッセージに返信する。
 * 本文・名前はログに出さない（user_id と結果だけ）
 */
export async function handleJoinCommand(event: unknown, options: JoinHandlerOptions): Promise<void> {
  const { joinUrl, context, throttle, sendReply, mutedOwnMessages, fetchFn = fetch, log = console.log } = options;
  const command = parseJoinCommand(event, context);
  if (!command) return;
  const chat = event as ChatMessageEvent;
  const userId = chat.chatter_user_id ?? '';
  const messageId = chat.message_id ?? '';
  const body = command.kind === 'join'
    ? { action: 'join', userId, userName: chat.chatter_user_name || chat.chatter_user_login || '', messageId, args: command.args, attached: command.attached }
    : { action: 'cancel', userId };
  const res = await fetchFn(joinUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${joinUrl} への送信に失敗しました: ${res.status}`);
  const { result, reply } = (await res.json()) as { result: string; reply: string | null };
  log(`参加受付: user_id=${userId} ${command.kind} → ${result}`);
  if (!reply || messageId === '') return;
  const release = throttle.tryAcquire(userId);
  if (!release) return;
  const unmute = mutedOwnMessages?.add(reply);
  try {
    await sendReply(reply, messageId);
  } catch (error) {
    // 返信が出ていないので、抑制の記録も戻す（次の !参加 で返せるように）
    release();
    unmute?.();
    log(`参加受付の返信を書き込めませんでした（user_id=${userId}）: ${describeError(error)}`);
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/**
 * 参加受付に関わるチャンネルのイベントを /api/join-queue に送る本文（関係ないイベントは null）。
 * メッセージの削除はそのメッセージで並んだ人、BAN・タイムアウトはその人を外し、配信の終了で受付の列を消す
 */
export function moderationRequest(type: string, event: unknown): Record<string, string> | null {
  const e = isRecord(event) ? event : {};
  if (type === 'channel.chat.message_delete' && typeof e.message_id === 'string' && e.message_id !== '') {
    return { action: 'removeMessage', messageId: e.message_id };
  }
  if (type === 'channel.chat.clear_user_messages' && typeof e.target_user_id === 'string' && e.target_user_id !== '') {
    return { action: 'removeUser', userId: e.target_user_id };
  }
  if (type === 'stream.offline') return { action: 'offline' };
  return null;
}

/** 削除・BAN・配信の終了を参加受付に知らせる。ログには user_id と結果だけ（本文・名前は出さない） */
export async function handleModerationEvent(type: string, event: unknown, joinUrl: string, fetchFn: FetchFn = fetch, log = console.log): Promise<void> {
  if (type === 'channel.chat.clear') {
    log('チャットが全消去されました（参加受付の列はそのまま）');
    return;
  }
  const body = moderationRequest(type, event);
  if (!body) return;
  const res = await fetchFn(joinUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`${joinUrl} への送信に失敗しました: ${res.status}`);
  const { removed } = (await res.json()) as { removed?: boolean };
  if (body.action === 'offline') log('配信が終わったので、参加受付の列を消しました');
  else if (body.action === 'removeUser') log(`参加受付: user_id=${body.userId} BAN・タイムアウト → ${removed ? 'removed' : 'notInQueue'}`);
  else log(`参加受付: メッセージの削除 → ${removed ? 'removed' : 'notInQueue'}`);
}

/** EventSub に新しく接続し直したことを参加受付に知らせる（手元に「その間の参加は受け付けられていない可能性あり」と出す） */
export async function publishReconnected(joinUrl: string, fetchFn: FetchFn = fetch): Promise<void> {
  const res = await fetchFn(joinUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'reconnected' }) });
  if (!res.ok) throw new Error(`${joinUrl} への送信に失敗しました: ${res.status}`);
}

// ---- 画面スタンプ ----

// スタンプを除いた文字がこれより長いメッセージは、言葉だけのメッセージではないので送らない（判定はアプリが辞書でする）
const MAX_STAMP_TEXT_LENGTH = 20;
// アプリが受け付けるスタンプの名前の数
const MAX_STAMP_EMOTES = 20;

export interface StampChat {
  text: string;
  emotes: string[];
}

/**
 * 画面スタンプの判定にアプリへ送るもの。text はスタンプ・メンションを除いた文字（NFKC・ゼロ幅 / 方向制御文字の除去）、
 * emotes はメッセージのスタンプの名前（前から順・重複なし）。配信者自身も出してよい（テロップの代わりに使える）。
 * 共有チャットのほかのチャンネル・ボット、文字が長いのにスタンプも無いメッセージは null（送らない）
 */
export function parseStampChat(event: unknown, context: JoinCommandContext): StampChat | null {
  const chat = (event ?? {}) as ChatMessageEvent;
  if (!chat.chatter_user_id) return null;
  if (chat.source_broadcaster_user_id && chat.source_broadcaster_user_id !== context.broadcasterId) return null;
  if (context.ignoredLogins.has((chat.chatter_user_login ?? '').toLowerCase())) return null;
  const fragments = chat.message?.fragments ?? [{ type: 'text', text: chat.message?.text ?? '' }];
  const raw = fragments.filter((f) => f.type === 'text').map((f) => f.text ?? '').join('');
  const text = raw.normalize('NFKC').replace(INVISIBLE_PATTERN, '').trim();
  const emotes = [...new Set(fragments.filter((f) => f.type === 'emote' && f.text).map((f) => f.text as string))].slice(0, MAX_STAMP_EMOTES);
  if (emotes.length === 0 && (text === '' || Array.from(text).length > MAX_STAMP_TEXT_LENGTH)) return null;
  // スタンプがあれば判定はそちらでするので、長い文字は送らない
  return { text: Array.from(text).length > MAX_STAMP_TEXT_LENGTH ? '' : text, emotes };
}

/** チャットのメッセージを /api/screen-stamp に送る。ログは出したとき・間隔の制限で出さなかったときだけ、user_id と結果（本文は出さない） */
export async function handleStampChat(event: unknown, stampUrl: string, context: JoinCommandContext, fetchFn: FetchFn = fetch, log = console.log): Promise<void> {
  const stamp = parseStampChat(event, context);
  if (!stamp) return;
  const userId = (event as ChatMessageEvent).chatter_user_id ?? '';
  const res = await fetchFn(stampUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'chat', userId, ...stamp }),
  });
  if (!res.ok) throw new Error(`${stampUrl} への送信に失敗しました: ${res.status}`);
  const { result, stampId } = (await res.json()) as { result: string; stampId: string | null };
  if (result === 'shown' || result === 'throttled') log(`画面スタンプ: user_id=${userId} ${stampId} → ${result}`);
}

/** 配信の終了を画面スタンプに知らせる（配信ごとの集計を閉じる） */
export async function publishStampOffline(stampUrl: string, fetchFn: FetchFn = fetch): Promise<void> {
  const res = await fetchFn(stampUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'offline' }) });
  if (!res.ok) throw new Error(`${stampUrl} への送信に失敗しました: ${res.status}`);
}

// ---- シャケみくじ ----

// メッセージ全体（スタンプを除く）が「!シャケみくじ」「!おみくじ」などのとき。「!」は無くてもよい（コマンドを使わない視聴者が多いため）が、
// 「おみくじ引きたいな」のような文には反応しない
const FORTUNE_PATTERN = /^!?\s*(?:シャケ|しゃけ|鮭)?\s*[おオ]?(?:みくじ|ミクジ)[!ー〜~。\s]*$/;

/** シャケみくじを引くメッセージか。前処理と、除くもの（共有チャットのほかのチャンネル・ボット）は画面スタンプと同じ。配信者自身も引ける */
export const parseFortuneCommand = (event: unknown, context: JoinCommandContext): boolean =>
  FORTUNE_PATTERN.test(parseStampChat(event, context)?.text ?? '');

export interface FortuneOutcome {
  // queued: 引けた / throttled: 同じ人の連投 / busy: 順番待ちがいっぱい / disabled: アプリの設定で無効
  result: string;
  fortune: string | null;
}

/**
 * シャケみくじのメッセージなら /api/salmon-fortune に送り、結果を返す（違えば null）。運勢の抽選・順番待ち・連投の制限はアプリがする。
 * ログには user_id と結果だけ（名前・本文は出さない）
 */
export async function handleFortuneCommand(
  event: unknown, fortuneUrl: string, context: JoinCommandContext, fetchFn: FetchFn = fetch, log: (message: string) => void = console.log,
): Promise<FortuneOutcome | null> {
  if (!parseFortuneCommand(event, context)) return null;
  const chat = event as ChatMessageEvent;
  const userId = chat.chatter_user_id ?? '';
  const res = await fetchFn(fortuneUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    // 名前が届かなくても引けるようにする（アプリは空の名前を受け付けない）
    body: JSON.stringify({
      action: 'draw', userId, userName: chat.chatter_user_name || chat.chatter_user_login || 'ゲスト',
      // コメントが削除されたときに取り消すため
      ...(chat.message_id && { messageId: chat.message_id }),
    }),
  });
  if (!res.ok) throw new Error(`${fortuneUrl} への送信に失敗しました: ${res.status}`);
  const { result, fortune } = (await res.json()) as FortuneOutcome;
  log(`シャケみくじ: user_id=${userId} → ${result}${fortune ? ` ${fortune}` : ''}`);
  return { result, fortune };
}

/**
 * コメントの削除・BAN（`moderationRequest` / TikTok の `deleteRequests` の本文）で、引いたシャケみくじ（出ているものと順番待ち・読み上げ）を取り消す。
 * 取り消すものがあったら true
 */
export async function removeFortune(body: Record<string, string>, fortuneUrl: string, fetchFn: FetchFn = fetch): Promise<boolean> {
  const res = await fetchFn(fortuneUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`${fortuneUrl} への送信に失敗しました: ${res.status}`);
  return ((await res.json()) as { removed?: boolean }).removed === true;
}

/** Twitch のチャットの削除・BAN・タイムアウトを、シャケみくじに知らせる（ほかのイベントでは何もしない） */
export async function handleFortuneModeration(
  type: string, event: unknown, fortuneUrl: string, fetchFn: FetchFn = fetch, log: (message: string) => void = console.log,
): Promise<void> {
  const body = moderationRequest(type, event);
  if (!body || body.action === 'offline') return;
  if (await removeFortune(body, fortuneUrl, fetchFn)) log('シャケみくじ: メッセージの削除・BAN で取り消しました');
}

// ---- クリップ ----

export interface Clip {
  clipId: string;
  editUrl: string;
}

export const CLIP_CREATED_TELOP = 'クリップしました！';
export const CLIP_FAILED_TELOP = 'クリップできませんでした';

/** クリップを作れなかった理由（コントロールパネルの履歴に出す） */
export function clipFailureReason(error: unknown): string {
  if (error instanceof HelixError && error.status === 404) return '配信していないため作れませんでした';
  if (error instanceof HelixError && error.status === 403) return 'クリップを作れない設定です（チャンネルのクリップの設定・権限を確認してください）';
  return (error as Error).message;
}

interface ClipProcessorOptions {
  clipApiUrl: string;
  createClip: () => Promise<Clip>;
  // 配信で知らせる（テロップ＋読み上げ）
  announce: (text: string) => Promise<void>;
  fetchFn?: FetchFn;
  log?: (message: string) => void;
}

/**
 * /api/clip の処理待ちの依頼を古い順に 1 件ずつクリップにして、結果を書き込む関数を作る。
 * 前回の処理が終わっていなければ何もしない。一度試した依頼はやり直さない（同じ依頼から 2 つ作らない）
 */
export function createClipProcessor(options: ClipProcessorOptions): () => Promise<void> {
  const { clipApiUrl, createClip, announce, fetchFn = fetch, log = console.log } = options;
  let running = false;
  // クリップを作ろうとした依頼。結果を書き込めなかったとき（Next.js の再起動など）に、同じ依頼でもう一度作らない
  const attempted = new Set<number>();

  const report = async (id: number, result: Record<string, unknown>) => {
    const res = await fetchFn(clipApiUrl, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, ...result }),
    });
    if (!res.ok) throw new Error(`${clipApiUrl} への結果の送信に失敗しました: ${res.status}`);
  };

  const processOne = async (id: number) => {
    attempted.add(id);
    let clip: Clip;
    try {
      clip = await createClip();
    } catch (error) {
      const reason = clipFailureReason(error);
      log(`クリップを作れませんでした: ${reason}`);
      await report(id, { status: 'failed', error: reason });
      await announce(CLIP_FAILED_TELOP).catch(() => {});
      return;
    }
    log(`クリップを作りました: ${clip.editUrl}`);
    await report(id, { status: 'created', ...clip });
    await announce(CLIP_CREATED_TELOP).catch(() => {});
  };

  return async () => {
    if (running) return;
    running = true;
    try {
      const res = await fetchFn(`${clipApiUrl}?status=pending`);
      if (!res.ok) throw new Error(`${clipApiUrl} の取得に失敗しました: ${res.status}`);
      const { clips } = (await res.json()) as { clips: { id: number }[] };
      for (const { id } of clips) {
        if (!attempted.has(id)) await processOne(id);
      }
    } finally {
      running = false;
    }
  };
}

// ---- テロップのコメント ----

interface ChatPostProcessorOptions {
  telopUrl: string;
  sendChatMessage: (text: string) => Promise<void>;
  // 読み上げない設定のテロップは、書き込んだコメントも読み上げない（戻ってくるのが書き込みの応答より先のことがあるので、書き込む前に登録する）
  mutedOwnMessages?: MutedOwnMessages;
  fetchFn?: FetchFn;
  log?: (message: string) => void;
}

/**
 * /api/telop のチャットへの書き込み待ちを 1 件ずつ書き込み、結果を返す関数を作る。
 * 拾ったことを先に伝え（picked）、アプリ側で期限切れにして読み上げないようにしてから書き込む。
 * 拾う前に期限切れになっていたら（404）書き込まない（もうテロップ側で読み上げているので）。
 * 前回の処理が終わっていなければ何もしない。一度試したものはやり直さない（同じテロップを 2 回書き込まない）
 */
export function createChatPostProcessor(options: ChatPostProcessorOptions): () => Promise<void> {
  const { telopUrl, sendChatMessage, mutedOwnMessages, fetchFn = fetch, log = console.log } = options;
  let running = false;
  const attempted = new Set<number>();

  const report = async (chatId: number, status: 'picked' | 'sent' | 'failed'): Promise<boolean> => {
    const res = await fetchFn(telopUrl, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chatId, status }),
    });
    if (res.status === 404) return false;
    if (!res.ok) throw new Error(`${telopUrl} への結果の送信に失敗しました: ${res.status}`);
    return true;
  };

  const processOne = async (chatId: number, text: string, speak: boolean) => {
    attempted.add(chatId);
    if (!(await report(chatId, 'picked'))) return;
    const unmute = speak ? undefined : mutedOwnMessages?.add(text);
    try {
      await sendChatMessage(text);
    } catch (error) {
      unmute?.();
      log(`テロップ「${text}」をチャットに書き込めませんでした: ${describeError(error)}`);
      await report(chatId, 'failed');
      return;
    }
    log(`テロップ「${text}」をチャットに書き込みました`);
    await report(chatId, 'sent');
  };

  return async () => {
    if (running) return;
    running = true;
    try {
      const res = await fetchFn(`${telopUrl}?view=chat`);
      if (!res.ok) throw new Error(`${telopUrl} の取得に失敗しました: ${res.status}`);
      const { chatPosts } = (await res.json()) as { chatPosts: { id: number; text: string; speak: boolean; picked: boolean }[] };
      for (const { id, text, speak, picked } of chatPosts) {
        // picked は前回の自分が拾ったもの（attempted に入っている）か、別に起動したスクリプトが拾ったもの
        if (!picked && !attempted.has(id)) await processOne(id, text, speak);
      }
    } finally {
      running = false;
    }
  };
}

/** テロップを出して読み上げる（読み上げが無効ならテロップだけ） */
export async function publishTelop(telopUrl: string, text: string, fetchFn: FetchFn = fetch): Promise<void> {
  const res = await fetchFn(telopUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, speak: true }),
  });
  if (!res.ok) throw new Error(`${telopUrl} への送信に失敗しました: ${res.status}`);
}

/** フォローのお礼のテロップ（演出・読み上げ付き）を依頼する。文言と、続いたフォローをまとめるのはアプリ側で決める */
export async function publishFollowTelop(telopUrl: string, fetchFn: FetchFn = fetch): Promise<void> {
  const res = await fetchFn(telopUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ event: 'follow' }),
  });
  if (!res.ok) throw new Error(`${telopUrl} への送信に失敗しました: ${res.status}`);
}

// ---- アプリへの送信 ----

export async function publishState(apiUrl: string, state: TwitchState, fetchFn: FetchFn = fetch): Promise<void> {
  const res = await fetchFn(apiUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(state),
  });
  if (!res.ok) throw new Error(`${apiUrl} への送信に失敗しました: ${res.status}`);
}

async function main(): Promise<void> {
  const clientId = process.env.TWITCH_CLIENT_ID;
  if (!clientId) {
    console.error('[twitch] TWITCH_CLIENT_ID が未設定です。.env.local に設定してください（tools/twitch-eventsub/README.md 参照）');
    process.exit(1);
  }
  const apiUrl = process.env.TWITCH_API_URL ?? 'http://localhost:3000/api/twitch';
  const speechUrl = process.env.TWITCH_SPEECH_API_URL ?? new URL('/api/speech', apiUrl).toString();
  const clipApiUrl = process.env.TWITCH_CLIP_API_URL ?? new URL('/api/clip', apiUrl).toString();
  const telopUrl = new URL('/api/telop', clipApiUrl).toString();
  const joinUrl = process.env.TWITCH_JOIN_API_URL ?? new URL('/api/join-queue', apiUrl).toString();
  const stampUrl = process.env.TWITCH_STAMP_API_URL ?? new URL('/api/screen-stamp', apiUrl).toString();
  const fortuneUrl = process.env.TWITCH_FORTUNE_API_URL ?? new URL('/api/salmon-fortune', apiUrl).toString();
  const log = (message: string) => console.log(`[twitch] ${message}`);

  const client = new TwitchClient({ clientId, tokenPath: process.env.TWITCH_TOKEN_PATH ?? DEFAULT_TOKEN_PATH, log });
  await client.authenticate();

  let state: TwitchState = { followerTotal: await client.getFollowerTotal(), goal: await client.getFollowerGoal(), lastFollowAt: null };
  const publish = () =>
    publishState(apiUrl, state).catch((error) => {
      log(`警告: ${describeError(error)}。Next.js アプリ（pnpm dev / docker-compose up）が起動しているか確認してください`);
    });
  await publish();
  log(`フォロワー数: ${state.followerTotal}${state.goal ? ` / 目標: ${state.goal.target}` : ''}`);

  let syncing = false;
  setInterval(async () => {
    if (syncing) return;
    syncing = true;
    try {
      const followerTotal = await client.getFollowerTotal();
      const goal = await client.getFollowerGoal();
      // await 中に届いた通知（lastFollowAt など）を消さないよう、取得後の最新の state に反映する
      state = { ...state, followerTotal, goal };
    } catch (error) {
      log(`同期に失敗しました: ${describeError(error)}`);
    } finally {
      syncing = false;
    }
    await publish();
  }, RESYNC_INTERVAL_MS);

  const processClipRequests = createClipProcessor({
    clipApiUrl,
    createClip: () => client.createClip(),
    announce: (text) => publishTelop(telopUrl, text),
    log,
  });
  let clipWarned = false;
  setInterval(() => {
    processClipRequests().then(
      () => {
        clipWarned = false;
      },
      (error) => {
        // Next.js が止まっている間、1 秒ごとに同じ警告を出し続けない
        if (!clipWarned) log(`警告: クリップの依頼を処理できませんでした: ${describeError(error)}`);
        clipWarned = true;
      },
    );
  }, CLIP_POLL_INTERVAL_MS);

  const mutedOwnMessages = new MutedOwnMessages();
  const processChatPosts = createChatPostProcessor({
    telopUrl,
    sendChatMessage: (text) => client.sendChatMessage(text),
    mutedOwnMessages,
    log,
  });
  let chatPostWarned = false;
  setInterval(() => {
    processChatPosts().then(
      () => {
        chatPostWarned = false;
      },
      (error) => {
        if (!chatPostWarned) log(`警告: テロップのコメントを処理できませんでした: ${describeError(error)}`);
        chatPostWarned = true;
      },
    );
  }, CHAT_POST_POLL_INTERVAL_MS);

  const chatContext: ChatSpeechContext = {
    broadcasterId: client.userId,
    greeted: new Set(),
    ignoredLogins: parseIgnoredLogins(process.env.TWITCH_SPEECH_IGNORE),
    mutedOwnMessages,
  };
  const joinOptions: JoinHandlerOptions = {
    joinUrl,
    context: chatContext,
    throttle: new ReplyThrottle(),
    sendReply: (text, replyParentId) => client.sendChatMessage(text, replyParentId),
    mutedOwnMessages,
    log,
  };

  const connection = new EventSubConnection(
    {
      onWelcome: (sessionId) => client.subscribeAll(sessionId),
      onNotification: (type, event) => {
        if (type === 'channel.chat.message') {
          // 視聴者の名前やコメントはログに出さない
          speakChatMessage(event, chatContext, (text) => publishSpeech(speechUrl, text)).catch((error) => {
            log(`警告: 読み上げを送信できませんでした: ${describeError(error)}`);
          });
          handleJoinCommand(event, joinOptions).catch((error) => {
            log(`警告: 参加受付に送信できませんでした: ${describeError(error)}`);
          });
          handleStampChat(event, stampUrl, chatContext, fetch, log).catch((error) => {
            log(`警告: 画面スタンプに送信できませんでした: ${describeError(error)}`);
          });
          handleFortuneCommand(event, fortuneUrl, chatContext, fetch, log).catch((error) => {
            log(`警告: シャケみくじに送信できませんでした: ${describeError(error)}`);
          });
          return;
        }
        if (type === 'stream.offline') {
          publishStampOffline(stampUrl).catch((error) => {
            log(`警告: 画面スタンプに配信の終了を送信できませんでした: ${describeError(error)}`);
          });
        }
        if (type.startsWith('channel.chat.') || type === 'stream.offline') {
          handleModerationEvent(type, event, joinUrl, fetch, log).catch((error) => {
            log(`警告: 参加受付に送信できませんでした: ${describeError(error)}`);
          });
          handleFortuneModeration(type, event, fortuneUrl, fetch, log).catch((error) => {
            log(`警告: シャケみくじに削除を送信できませんでした: ${describeError(error)}`);
          });
          return;
        }
        state = applyNotification(state, type, event, Date.now());
        log(`${type} を受信しました（フォロワー数: ${state.followerTotal}）`);
        void publish();
        if (type === 'channel.follow') {
          // フォローした人の名前はログにもテロップにも出さない
          publishFollowTelop(telopUrl).catch((error) => {
            log(`警告: フォローのテロップを送信できませんでした: ${describeError(error)}`);
          });
        }
      },
      onError: (error) => {
        console.error(`[twitch] ${error.message}`);
        process.exit(1);
      },
      onResubscribed: () => {
        log('EventSub に接続し直しました。切れていた間のチャット（!参加 など）は届いていません');
        publishReconnected(joinUrl).catch((error) => {
          log(`警告: 参加受付に再接続を知らせられませんでした: ${describeError(error)}`);
        });
      },
    },
    undefined,
    log,
  );
  connection.start();

  process.on('SIGINT', () => {
    connection.stop();
    process.exit(0);
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`[twitch] ${describeError(error)}`);
    process.exit(1);
  });
}
