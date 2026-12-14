/**
 * TikTok LIVE 連携スクリプトのイベントの記録（JSONL）。配信の後に読んで、次に何を作るかを決めるため。
 *
 * 書くのは種類ごとに決めた項目だけ（`describeEventForLog`）。**視聴者の名前・コメントの本文・ユーザー ID・メッセージ ID は書かない。**
 * 書いてよいのは、配信全体の数（視聴者数・いいねの累計・フォロワー数）、ギフトの種類（名前・ダイヤ数）、
 * コメントの形（文字数・`!` コマンドの名前・スタンプの数）と、アプリに送った結果だけ。
 */
import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export type LogRecord = Record<string, string | number | boolean | null | string[]>;

type Obj = Record<string, unknown>;

const isObj = (value: unknown): value is Obj => typeof value === 'object' && value !== null && !Array.isArray(value);
const obj = (value: unknown): Obj => (isObj(value) ? value : {});
const str = (value: unknown): string | null => (typeof value === 'string' ? value : null);
const lengthOf = (value: unknown): number => (Array.isArray(value) ? value.length : 0);

/** 数（number か、数字だけの文字列）。それ以外は null */
export function num(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && /^\d+$/.test(value)) return Number(value);
  return null;
}

// `!` コマンドの名前として書く長さ（引数は書かない）
const MAX_COMMAND_LENGTH = 10;

/**
 * コメントの送られた時刻から受け取るまでの遅れ（ミリ秒）。時刻はミリ秒（秒で来たら直す）。
 * 取れない・おかしな値（1 時間より大きい・未来すぎる）は null
 */
export function chatDelayMs(createTime: unknown, receivedAt: number): number | null {
  const raw = num(createTime);
  if (raw === null || raw <= 0) return null;
  const sentAt = raw < 1e12 ? raw * 1000 : raw;
  const delay = receivedAt - sentAt;
  return delay < -60_000 || delay > 3_600_000 ? null : delay;
}

/**
 * コメントの本文から、`!` コマンドの名前（「!参加」など。引数は除く）だけを取り出す。コマンドでなければ null。
 * 全角の「！」も半角にそろえる
 */
export function commandName(content: string): string | null {
  const text = content.normalize('NFKC').trim();
  if (!text.startsWith('!')) return null;
  const name = text.split(/\s/)[0];
  return Array.from(name).slice(0, MAX_COMMAND_LENGTH).join('');
}

/**
 * ライブラリのイベントを記録に変える（`t` などの共通の項目は `EventLog` が足す）。
 * 項目を決めていないイベントは、種類と（最初の 1 回だけ）上の階層の項目の名前だけ（値は書かない）
 */
export function describeEventForLog(name: string, data: unknown, receivedAt: number, seen: Set<string>): LogRecord {
  const d = obj(data);
  switch (name) {
    case 'chat': {
      const content = str(d.content) ?? '';
      return {
        type: 'chat',
        length: Array.from(content).length,
        command: commandName(content),
        emotes: lengthOf(d.emotes),
        anchor: obj(d.userIdentity).isAnchor === true,
        delayMs: chatDelayMs(obj(d.common).createTime, receivedAt),
      };
    }
    case 'gift': {
      const gift = obj(d.gift);
      return {
        type: 'gift',
        giftId: num(d.giftId),
        name: str(gift.name),
        diamonds: num(gift.diamondCount),
        combo: gift.combo === true,
        giftType: num(gift.type),
        repeatCount: num(d.repeatCount),
        repeatEnd: num(d.repeatEnd),
        comboCount: num(d.comboCount),
        groupCount: num(d.groupCount),
      };
    }
    case 'like':
      return { type: 'like', count: num(d.likeCount ?? d.count), total: num(d.totalLikeCount ?? d.total) };
    case 'roomUser':
      return { type: 'roomUser', total: num(d.total), totalUser: num(d.totalUser) };
    case 'follow':
      return { type: 'follow', followCount: num(d.followCount) };
    case 'imDelete':
      return { type: 'imDelete', messages: lengthOf(d.deleteMsgIds), users: lengthOf(d.deleteUserIds) };
    case 'emote':
      return { type: 'emote', keys: Object.keys(d).sort() };
    default: {
      const record: LogRecord = { type: 'event', name };
      if (!seen.has(name)) {
        seen.add(name);
        record.keys = Object.keys(d).sort();
      }
      return record;
    }
  }
}

/** 1 件 1 行の JSON で追記する。書けなくても連携は止めない（最初の 1 回だけ知らせる） */
export class EventLog {
  private path: string | null;
  private warn: (message: string) => void;
  private failed = false;
  private now: () => number;
  /** 項目の名前を書いたことのあるイベント（決めていないイベントの形を 1 回だけ書く） */
  readonly seen = new Set<string>();

  constructor(path: string | null, warn: (message: string) => void, now: () => number = Date.now) {
    this.path = path;
    this.warn = warn;
    this.now = now;
    if (path) mkdirSync(dirname(path), { recursive: true });
  }

  write(record: LogRecord): void {
    if (!this.path) return;
    try {
      appendFileSync(this.path, `${JSON.stringify({ t: this.now(), ...record })}\n`);
    } catch (error) {
      if (!this.failed) this.warn(`警告: イベントの記録を書けませんでした: ${String(error)}`);
      this.failed = true;
    }
  }

  /** ライブラリのイベントを記録する */
  event(name: string, data: unknown): void {
    if (!this.path) return;
    this.write(describeEventForLog(name, data, this.now(), this.seen));
  }
}
