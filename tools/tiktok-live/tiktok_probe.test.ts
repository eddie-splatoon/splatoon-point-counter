// @vitest-environment node
import { describe, it, expect } from 'vitest';

import {
  MAX_SHAPE_DEPTH,
  ProbeStats,
  describeError,
  describeShape,
  findFollowerCounts,
  formatDuration,
  publicValues,
} from './tiktok_probe';

const chat = {
  comment: 'ナイス！ひみつのほんぶん',
  user: { userId: '7000000000000000001', uniqueId: 'secret_viewer', nickname: 'ひみつのなまえ', badges: [] },
  emotes: [{ emoteId: 'e1', image: { url: 'https://example.com/a.png' } }],
};

describe('describeShape', () => {
  it('項目の名前・型・値の有無だけを返す', () => {
    const fields = describeShape(chat);
    expect(fields).toContainEqual({ path: 'comment', type: 'string', filled: true });
    expect(fields).toContainEqual({ path: 'user.userId', type: 'string', filled: true });
    expect(fields).toContainEqual({ path: 'user.badges', type: 'array', filled: false });
    expect(fields).toContainEqual({ path: 'emotes[].emoteId', type: 'string', filled: true });
  });

  it('空文字・0・null は値なしとみなす', () => {
    expect(describeShape({ a: '', b: 0, c: null, d: BigInt(0), e: BigInt(3) })).toEqual([
      { path: 'a', type: 'string', filled: false },
      { path: 'b', type: 'number', filled: false },
      { path: 'c', type: 'null', filled: false },
      { path: 'd', type: 'bigint', filled: false },
      { path: 'e', type: 'bigint', filled: true },
    ]);
  });

  it('深いところは見ない', () => {
    const deep = { a: { b: { c: { d: { e: { f: 1 } } } } } };
    const paths = describeShape(deep).map((field) => field.path);
    expect(paths).toContain('a.b.c.d');
    expect(paths.some((path) => path.split('.').length > MAX_SHAPE_DEPTH)).toBe(false);
  });

  it('関数は数えない', () => {
    expect(describeShape({ toJSON: () => 'x', a: 1 })).toEqual([{ path: 'a', type: 'number', filled: true }]);
  });
});

describe('findFollowerCounts', () => {
  it('配信者のフォロワー数を探し、配列の中（視聴者）は見ない', () => {
    const roomInfo = {
      owner: { nickname: 'streamer', follow_info: { follower_count: 136, following_count: 5 } },
      stats: { followerCount: '136' },
      ranks: [{ user: { follow_info: { follower_count: 999 } } }],
    };
    expect(findFollowerCounts(roomInfo)).toEqual([
      { path: 'owner.follow_info.follower_count', value: '136' },
      { path: 'stats.followerCount', value: '136' },
    ]);
  });

  it('部屋の情報が無ければ空', () => {
    expect(findFollowerCounts(null)).toEqual([]);
  });
});

describe('publicValues', () => {
  it('配信全体の数だけを取り出す', () => {
    expect(publicValues('follow', { followCount: '1234', user: chat.user })).toEqual({ followCount: '1234' });
    expect(publicValues('roomUser', { total: '42', totalUser: '300', ranks: [] })).toEqual({
      total: '42',
      totalUser: '300',
    });
  });

  it('数でない値・決めていないイベントは出さない', () => {
    expect(publicValues('follow', { followCount: 'secret_viewer' })).toEqual({});
    expect(publicValues('chat', chat)).toEqual({});
    expect(publicValues('follow', null)).toEqual({});
  });
});

describe('ProbeStats', () => {
  it('件数と形をまとめ、値はまとめに出さない', () => {
    const stats = new ProbeStats(0);
    stats.recordConnected(3_000);
    stats.recordEvent('chat', chat);
    stats.recordEvent('chat', { ...chat, user: { ...chat.user, userId: '' } });
    stats.recordEvent('like', { count: 2, total: '5' });
    stats.recordDisconnected();
    stats.recordError(new TypeError('x'));

    const report = stats.report(65_000);
    expect(report).toContain('つながるまで: 3 秒');
    expect(report).toContain('接続: 1 回 / 切断: 1 回');
    expect(report).toContain('エラー: TypeError=1');
    expect(report).toContain('件数: chat=2 like=1（最新: like.total=5）');
    expect(report).toContain('--- chat（2 件）');
    expect(report).toContain('user.userId: string（値あり 1/2）');
    for (const secret of ['ひみつのほんぶん', 'secret_viewer', 'ひみつのなまえ', '7000000000000000001', 'example.com']) {
      expect(report).not.toContain(secret);
    }
  });

  it('最初につながった時刻を残す', () => {
    const stats = new ProbeStats(0);
    stats.recordConnected(1_000);
    stats.recordConnected(9_000);
    expect(stats.connectedAt).toBe(1_000);
    expect(stats.connects).toBe(2);
  });

  it('つながらなかったとき・イベントが無いとき', () => {
    const report = new ProbeStats(0).report(0);
    expect(report).toContain('つながるまで: つながらなかった');
    expect(report).toContain('件数: （まだイベントなし）');
  });
});

describe('formatDuration / describeError', () => {
  it('分と秒で表す', () => {
    expect(formatDuration(5_400)).toBe('5 秒');
    expect(formatDuration(125_000)).toBe('2 分 5 秒');
  });

  it('エラーの種類と内容', () => {
    expect(describeError(new RangeError('bad'))).toBe('RangeError: bad');
    expect(describeError('oops')).toBe('oops');
  });

  it('ライブラリのエラーはクラスの名前を使い、{info, exception} は中身を出す', () => {
    // ライブラリのエラーは name を設定しない（'Error' のまま）
    const UserOfflineError = class extends Error {};
    const error = new UserOfflineError("The requested user isn't online :(");
    expect(describeError(error)).toBe("UserOfflineError: The requested user isn't online :(");
    expect(describeError({ info: 'Error while connecting', exception: error })).toBe(
      "UserOfflineError: The requested user isn't online :(（Error while connecting）",
    );

    const stats = new ProbeStats(0);
    stats.recordError({ info: 'x', exception: error });
    stats.recordError(error);
    expect(stats.report(0)).toContain('エラー: UserOfflineError=2');
  });
});
