// @vitest-environment node
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { __TEST_ONLY_setDb, openDb } from '@/infrastructure/sqlite/connection';

import { __TEST_ONLY_resetSalmonFortune } from '../../../lib/salmonFortune';
import { DEFAULT_FORTUNE_SETTINGS, isFortuneId } from '../../../lib/salmonFortuneTypes';
import { __TEST_ONLY_resetSpeechQueue } from '../../../lib/speech';

import { GET, POST, PUT } from './route';

// 外部のスケジュール API につながない
vi.mock('../../../lib/salmonScheduleFetch', () => ({ peekSalmonSchedule: () => null }));

const URL_BASE = 'http://localhost/api/salmon-fortune';
const request = (method: 'POST' | 'PUT', body: unknown, contentType = 'application/json') =>
  new NextRequest(URL_BASE, { method, headers: { 'Content-Type': contentType }, body: typeof body === 'string' ? body : JSON.stringify(body) });
const get = async (query = '') => (await GET(new NextRequest(`${URL_BASE}${query}`))).json();
const post = async (body: unknown) => (await POST(request('POST', body))).json();

beforeEach(() => {
  __TEST_ONLY_setDb(openDb(':memory:'));
  __TEST_ONLY_resetSalmonFortune();
  __TEST_ONLY_resetSpeechQueue();
});

describe('Salmon fortune API', () => {
  it('draws a fortune for a viewer without returning the user id', async () => {
    const drawn = await post({ action: 'draw', userId: '1', userName: 'エディ' });
    expect(drawn.result).toBe('queued');
    expect(isFortuneId(drawn.fortune)).toBe(true);

    const { draws } = await get();
    expect(draws).toHaveLength(1);
    expect(draws[0]).toMatchObject({ userName: 'エディ', fortune: drawn.fortune });
    expect(Object.keys(draws[0]).sort()).toEqual(['fortune', 'id', 'message', 'startAt', 'userName']);

    expect(await post({ action: 'draw', userId: '1', userName: 'エディ' })).toEqual({ result: 'throttled', fortune: null });
  });

  it('takes back the draws of a banned user or a deleted message', async () => {
    await post({ action: 'draw', userId: '1', userName: 'エディ', messageId: 'm1' });
    await post({ action: 'draw', userId: '2', userName: 'ほかの人', messageId: 'm2' });
    expect(await post({ action: 'removeUser', userId: '1' })).toEqual({ removed: true });
    expect((await get()).draws.map((d: { userName: string }) => d.userName)).toEqual(['ほかの人']);
    expect(await post({ action: 'removeMessage', messageId: 'm2' })).toEqual({ removed: true });
    expect(await post({ action: 'removeMessage', messageId: 'm2' })).toEqual({ removed: false });
    expect((await get()).draws).toEqual([]);
  });

  it('draws a test fortune', async () => {
    expect(await post({ action: 'test', fortune: 'daikyo' })).toEqual({ result: 'queued', fortune: 'daikyo' });
    expect((await post({ action: 'test' })).result).toBe('queued');
  });

  it('rejects non-JSON and invalid requests', async () => {
    expect((await POST(request('POST', 'action=draw', 'text/plain'))).status).toBe(415);
    for (const body of ['{', 'null', { action: 'pray' }, { action: 'draw', userName: 'a' }, { action: 'draw', userId: '1' },
      { action: 'draw', userId: '1', userName: 'あ'.repeat(201) }, { action: 'test', fortune: 'toString' },
      { action: 'draw', userId: '1', userName: 'a', messageId: 1 }, { action: 'removeUser' }, { action: 'removeMessage', messageId: '' }]) {
      expect((await POST(request('POST', body))).status, JSON.stringify(body)).toBe(400);
    }
    expect((await PUT(request('PUT', { settings: {} }, 'text/plain'))).status).toBe(415);
    expect((await PUT(request('PUT', { settings: { enabled: true, soundVolume: 2 } }))).status).toBe(400);
  });

  it('saves and returns the settings', async () => {
    expect(await get('?view=settings')).toEqual(DEFAULT_FORTUNE_SETTINGS);
    const settings = { enabled: false, soundVolume: 0.3 };
    expect(await (await PUT(request('PUT', { settings }))).json()).toEqual(settings);
    expect(await get('?view=settings')).toEqual(settings);
    expect(await post({ action: 'draw', userId: '1', userName: 'エディ' })).toEqual({ result: 'disabled', fortune: null });
  });
});
