// @vitest-environment node
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, it, expect, vi } from 'vitest';

import { EventLog, chatDelayMs, commandName, describeEventForLog } from './event_log';

const NOW = 1_765_000_000_000;

const chat = {
  user: { id: '7012345678901234567', nickname: 'イカ太郎', displayId: 'ika_taro', secUid: 'MS4wsecret' },
  content: '!参加 でんせつ820',
  emotes: [{ emoteId: '1' }],
  userIdentity: { isAnchor: false },
  common: { msgId: '7444', createTime: String(NOW - 1500) },
};

describe('describeEventForLog', () => {
  it('コメントは形だけを書き、名前・本文・ID は書かない', () => {
    const record = describeEventForLog('chat', chat, NOW, new Set());
    expect(record).toEqual({ type: 'chat', length: 11, command: '!参加', emotes: 1, anchor: false, delayMs: 1500 });
    expect(JSON.stringify(record)).not.toMatch(/7012345678901234567|イカ太郎|ika_taro|でんせつ|7444|MS4w/);
  });

  it('ギフトは種類と個数を書く', () => {
    const gift = {
      giftId: '5655',
      gift: { name: 'Rose', diamondCount: 1, combo: true, type: 1 },
      repeatCount: 3,
      repeatEnd: 1,
      comboCount: 3,
      groupCount: 1,
      user: chat.user,
    };
    expect(describeEventForLog('gift', gift, NOW, new Set())).toEqual({
      type: 'gift',
      giftId: 5655,
      name: 'Rose',
      diamonds: 1,
      combo: true,
      giftType: 1,
      repeatCount: 3,
      repeatEnd: 1,
      comboCount: 3,
      groupCount: 1,
    });
  });

  it('いいね・視聴者数・フォロー・削除は数だけ', () => {
    expect(describeEventForLog('like', { likeCount: 15, totalLikeCount: 120, user: chat.user }, NOW, new Set())).toEqual({ type: 'like', count: 15, total: 120 });
    expect(describeEventForLog('roomUser', { total: '3', totalUser: '157', ranks: [{ user: chat.user }] }, NOW, new Set())).toEqual({
      type: 'roomUser',
      total: 3,
      totalUser: 157,
    });
    expect(describeEventForLog('follow', { followCount: '137', user: chat.user }, NOW, new Set())).toEqual({ type: 'follow', followCount: 137 });
    expect(describeEventForLog('imDelete', { deleteMsgIds: ['1', '2'], deleteUserIds: [] }, NOW, new Set())).toEqual({
      type: 'imDelete',
      messages: 2,
      users: 0,
    });
  });

  it('項目を決めていないイベントは、種類と最初の 1 回だけ項目の名前（値は書かない）', () => {
    const seen = new Set<string>();
    expect(describeEventForLog('member', { user: chat.user, action: 1 }, NOW, seen)).toEqual({ type: 'event', name: 'member', keys: ['action', 'user'] });
    expect(describeEventForLog('member', { user: chat.user, action: 1 }, NOW, seen)).toEqual({ type: 'event', name: 'member' });
  });
});

describe('commandName', () => {
  it('! で始まる最初の語だけ（全角もそろえる）', () => {
    expect(commandName('！参加 でんせつ')).toBe('!参加');
    expect(commandName('こんにちは')).toBeNull();
  });
});

describe('chatDelayMs', () => {
  it('ミリ秒・秒のどちらでも遅れを出し、おかしな値は null', () => {
    expect(chatDelayMs(String(NOW - 800), NOW)).toBe(800);
    expect(chatDelayMs(Math.floor((NOW - 2000) / 1000), NOW)).toBe(2000);
    expect(chatDelayMs('0', NOW)).toBeNull();
    expect(chatDelayMs(undefined, NOW)).toBeNull();
    expect(chatDelayMs(String(NOW - 7_200_000), NOW)).toBeNull();
  });
});

describe('EventLog', () => {
  it('1 件 1 行の JSON で追記し、path が無ければ何もしない', () => {
    const dir = mkdtempSync(join(tmpdir(), 'tiktok-log-'));
    try {
      const path = join(dir, 'sub', 'events.jsonl');
      const log = new EventLog(path, vi.fn(), () => NOW);
      log.write({ type: 'start' });
      log.event('follow', { followCount: '137' });
      const lines = readFileSync(path, 'utf8').trim().split('\n').map((line) => JSON.parse(line));
      expect(lines).toEqual([
        { t: NOW, type: 'start' },
        { t: NOW, type: 'follow', followCount: 137 },
      ]);
      expect(() => new EventLog(null, vi.fn()).write({ type: 'start' })).not.toThrow();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
