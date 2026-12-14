// TikTok LIVE のイベントを、ログインせずに読むだけで受け取り、種類ごとの件数と形（項目と型）を記録する
// 下調べ用のスクリプト。アプリの API には何も送らない。
// 視聴者の名前・本文・ID などの値はログに出さない（項目の名前・型・値が入っていた件数だけ）。
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** 形を調べる深さの上限（ユーザーのバッジなど、深いところは見ない） */
export const MAX_SHAPE_DEPTH = 4;
/** 切断されたあと、つなぎ直すまでの待ち時間 */
export const RECONNECT_DELAY_MS = 10_000;
/** 途中経過を出す間隔（落ちたときにも結果が残るように） */
export const REPORT_INTERVAL_MS = 5 * 60_000;

/**
 * 値をそのまま出してよい項目（配信全体の数だけ。視聴者の個人情報は含まない）。
 * 意味を確かめるため（`follow.followCount` が配信者のフォロワー総数か、など）
 */
export const PUBLIC_FIELDS: Record<string, string[]> = {
  follow: ['followCount'],
  roomUser: ['total', 'totalUser'],
  like: ['total'],
};

/** PUBLIC_FIELDS の項目のうち、数として読める値だけを取り出す */
export function publicValues(name: string, data: unknown): Record<string, string> {
  const values: Record<string, string> = {};
  if (!data || typeof data !== 'object') return values;
  for (const key of PUBLIC_FIELDS[name] ?? []) {
    const value = (data as Record<string, unknown>)[key];
    if ((typeof value === 'string' && /^\d+$/.test(value)) || typeof value === 'number' || typeof value === 'bigint') {
      values[key] = String(value);
    }
  }
  return values;
}

/**
 * 接続時の部屋の情報（`connection.roomInfo`）から、配信者のフォロワー数らしい値（`follower_count` など）を探す。
 * 配列の中（視聴者のランキングなど）は見ない（視聴者の情報を出さないため）
 */
export function findFollowerCounts(value: unknown, prefix = '', depth = 0): { path: string; value: string }[] {
  if (!value || typeof value !== 'object' || Array.isArray(value) || depth > 5) return [];
  const found: { path: string; value: string }[] = [];
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (/^follower_?count$/i.test(key)) {
      if ((typeof child === 'string' && /^\d+$/.test(child)) || typeof child === 'number') {
        found.push({ path, value: String(child) });
      }
    } else {
      found.push(...findFollowerCounts(child, path, depth + 1));
    }
  }
  return found;
}

export type FieldShape = {
  path: string;
  type: string;
  /** 値が入っていたか（空文字・0・空の配列・null は入っていないとみなす） */
  filled: boolean;
};

function typeOf(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (value instanceof Uint8Array) return 'bytes';
  return typeof value;
}

function isFilled(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (typeof value === 'string') return value.length > 0;
  if (typeof value === 'number') return value !== 0;
  if (typeof value === 'bigint') return value !== BigInt(0);
  if (Array.isArray(value) || value instanceof Uint8Array) return value.length > 0;
  return true;
}

/** イベントの値を、項目の名前（`user.userId` など）・型・値の有無の一覧にする。値そのものは返さない */
export function describeShape(value: unknown, prefix = '', depth = 0): FieldShape[] {
  const type = typeOf(value);
  const own: FieldShape[] = prefix ? [{ path: prefix, type, filled: isFilled(value) }] : [];
  if (depth >= MAX_SHAPE_DEPTH) return own;
  if (Array.isArray(value)) {
    // 配列は最初の要素だけ見る（要素ごとに形は同じとみなす）
    return value.length > 0 ? [...own, ...describeShape(value[0], `${prefix}[]`, depth + 1)] : own;
  }
  if (type !== 'object') return own;
  const children = Object.entries(value as Record<string, unknown>)
    .filter(([, child]) => typeof child !== 'function')
    .flatMap(([key, child]) => describeShape(child, prefix ? `${prefix}.${key}` : key, depth + 1));
  return [...own, ...children];
}

type FieldStats = { types: Set<string>; filled: number };
type EventStats = { count: number; fields: Map<string, FieldStats> };

/** 受け取ったイベントの件数と形を集める */
export class ProbeStats {
  startedAt: number;
  connectedAt: number | null = null;
  connects = 0;
  disconnects = 0;
  errors = new Map<string, number>();
  events = new Map<string, EventStats>();
  /** PUBLIC_FIELDS の最新の値（`roomUser.total` など） */
  latest = new Map<string, string>();

  constructor(now: number) {
    this.startedAt = now;
  }

  recordConnected(now: number): void {
    this.connects += 1;
    if (this.connectedAt === null) this.connectedAt = now;
  }

  recordDisconnected(): void {
    this.disconnects += 1;
  }

  recordError(error: unknown): void {
    const name = errorName(unwrapError(error));
    this.errors.set(name, (this.errors.get(name) ?? 0) + 1);
  }

  recordEvent(name: string, data: unknown): void {
    let stats = this.events.get(name);
    if (!stats) {
      stats = { count: 0, fields: new Map() };
      this.events.set(name, stats);
    }
    stats.count += 1;
    for (const [key, value] of Object.entries(publicValues(name, data))) {
      this.latest.set(`${name}.${key}`, value);
    }
    for (const field of describeShape(data)) {
      let fieldStats = stats.fields.get(field.path);
      if (!fieldStats) {
        fieldStats = { types: new Set(), filled: 0 };
        stats.fields.set(field.path, fieldStats);
      }
      fieldStats.types.add(field.type);
      if (field.filled) fieldStats.filled += 1;
    }
  }

  /** 件数だけの 1 行（途中経過用） */
  countsLine(): string {
    const counts = [...this.events.entries()]
      .sort((a, b) => b[1].count - a[1].count)
      .map(([name, stats]) => `${name}=${stats.count}`);
    const line = counts.length > 0 ? counts.join(' ') : '（まだイベントなし）';
    return this.latest.size > 0 ? `${line}（最新: ${this.latestLine()}）` : line;
  }

  /** PUBLIC_FIELDS の最新の値の 1 行 */
  latestLine(): string {
    return [...this.latest.entries()].map(([key, value]) => `${key}=${value}`).join(' ');
  }

  /** まとめ（件数・形・接続の様子）。値は含めない */
  report(now: number): string {
    const lines = [
      '===== TikTok LIVE の検証のまとめ =====',
      `経過: ${formatDuration(now - this.startedAt)}`,
      `つながるまで: ${this.connectedAt === null ? 'つながらなかった' : formatDuration(this.connectedAt - this.startedAt)}`,
      `接続: ${this.connects} 回 / 切断: ${this.disconnects} 回`,
      `エラー: ${this.errors.size === 0 ? 'なし' : [...this.errors.entries()].map(([name, count]) => `${name}=${count}`).join(' ')}`,
      `件数: ${this.countsLine()}`,
    ];
    for (const [name, stats] of [...this.events.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      lines.push('', `--- ${name}（${stats.count} 件）`);
      for (const [path, field] of [...stats.fields.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
        lines.push(`  ${path}: ${[...field.types].sort().join('|')}（値あり ${field.filled}/${stats.count}）`);
      }
    }
    return lines.join('\n');
  }
}

export function formatDuration(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  const minutes = Math.floor(seconds / 60);
  return minutes > 0 ? `${minutes} 分 ${seconds % 60} 秒` : `${seconds} 秒`;
}

/** ライブラリの error イベントは `{info, exception}` で届くので、中のエラーを取り出す */
export function unwrapError(error: unknown): unknown {
  if (error && typeof error === 'object' && !(error instanceof Error) && 'exception' in error) {
    return (error as { exception: unknown }).exception;
  }
  return error;
}

/** エラーの種類。ライブラリのエラーは name が 'Error' のままなので、クラスの名前（UserOfflineError など）を使う */
export function errorName(error: unknown): string {
  if (!(error instanceof Error)) return typeof error;
  const className = error.constructor.name;
  return className && className !== 'Error' ? className : error.name || 'Error';
}

/** エラーの種類と内容（ライブラリのエラーは配信者のユーザー名を含むことがあるが、視聴者の情報は含まない） */
export function describeError(error: unknown): string {
  const info =
    error && typeof error === 'object' && 'info' in error && typeof error.info === 'string' ? `（${error.info}）` : '';
  const inner = unwrapError(error);
  if (inner instanceof Error) return `${errorName(inner)}: ${inner.message}${info}`;
  return `${String(inner)}${info}`;
}

async function main(): Promise<void> {
  const username = process.env.TIKTOK_USERNAME?.trim();
  if (!username) {
    console.error('TIKTOK_USERNAME（配信する TikTok のユーザー名）を .env.local に設定してください');
    process.exit(1);
  }
  const signApiKey = process.env.TIKTOK_SIGN_API_KEY?.trim() || undefined;

  // 依存はこのディレクトリにだけ入れる（アプリ本体・CI のテストでは読み込まない）
  const { TikTokLiveConnection, WebcastEvent, ControlEvent, UserOfflineError } = await import(
    'tiktok-live-connector'
  );

  const stats = new ProbeStats(Date.now());
  const connection = new TikTokLiveConnection(username, signApiKey ? { signApiKey } : {});
  let stopping = false;

  const finish = async (code: number): Promise<void> => {
    if (stopping) return;
    stopping = true;
    console.log(stats.report(Date.now()));
    try {
      await connection.disconnect();
    } catch {
      // 終わるところなので無視する
    }
    process.exit(code);
  };

  for (const name of Object.values(WebcastEvent) as string[]) {
    // ライブラリが知っているイベントをすべて数える（どれが来るかを調べるため）
    connection.on(name as never, ((data: unknown) => {
      stats.recordEvent(name, data);
      if (name === WebcastEvent.FOLLOW) {
        const values = publicValues(name, data);
        console.log(`フォローを受け取りました（followCount=${values.followCount ?? '不明'}）`);
      }
      if (name === WebcastEvent.STREAM_END) {
        console.log('配信が終わりました');
        void finish(0);
      }
    }) as never);
  }
  connection.on(ControlEvent.CONNECTED, () => {
    stats.recordConnected(Date.now());
    console.log('つながりました');
    // 配信の開始時のフォロワー数が取れるか（フォロワーゲージの初期値に要る）
    const counts = findFollowerCounts(connection.roomInfo);
    console.log(
      counts.length > 0
        ? `接続時のフォロワー数: ${counts.map(({ path, value }) => `${path}=${value}`).join(' ')}`
        : '接続時のフォロワー数: 部屋の情報に見つかりませんでした',
    );
  });
  connection.on(ControlEvent.DISCONNECTED, () => {
    stats.recordDisconnected();
    if (stopping) return;
    console.log(`切断されました。${RECONNECT_DELAY_MS / 1000} 秒後につなぎ直します`);
    setTimeout(() => void connect(), RECONNECT_DELAY_MS);
  });
  connection.on(ControlEvent.ERROR, (error: unknown) => {
    stats.recordError(error);
    console.error(`エラー: ${describeError(error)}`);
  });

  const connect = async (): Promise<void> => {
    if (stopping) return;
    try {
      await connection.connect();
    } catch (error) {
      stats.recordError(error);
      console.error(`つなげませんでした: ${describeError(error)}`);
      if (stats.connectedAt === null) {
        if (error instanceof UserOfflineError) console.error('配信していないようです');
        await finish(1);
        return;
      }
      setTimeout(() => void connect(), RECONNECT_DELAY_MS);
    }
  };

  process.on('SIGINT', () => void finish(0));
  process.on('SIGTERM', () => void finish(0));
  setInterval(() => console.log(`途中経過: ${stats.countsLine()}`), REPORT_INTERVAL_MS).unref();

  console.log(`@${username} の配信につなぎます（読むだけ。Ctrl+C でまとめを出して終わる）`);
  await connect();
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  void main();
}
