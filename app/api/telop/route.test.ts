// @vitest-environment node
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CHAT_PICKUP_TTL_MS, CHAT_RESULT_TTL_MS, createTelopState } from '@/application/telop/telopService';
import { speechService, telopService } from '@/composition/container';
import { memory } from '@/composition/state';
import { resetForTest } from '@/composition/testing';
import { FOLLOW_SPEECH_TEXT, FOLLOW_TELOP_COOLDOWN_MS, FOLLOW_TELOP_TEXT, getDefaultTelopSettings } from '@/domain/telop/telop';
import { APP_STATE_KEYS, setAppState } from '@/infrastructure/sqlite/appState';

import { GET, PATCH, POST, PUT } from './route';

const request = (method: 'POST' | 'PUT' | 'PATCH', body: unknown, contentType = 'application/json') =>
  new NextRequest('http://localhost/api/telop', {
    method,
    headers: { 'Content-Type': contentType },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

const NOW = 1_700_000_000_000;

beforeEach(() => {
  resetForTest();
  memory.telop.set({ ...createTelopState(), nextChatId: 1 });
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Telop API', () => {
  it('returns the default presets and no telop at first', async () => {
    expect(await (await GET()).json()).toEqual({ presets: getDefaultTelopSettings().presets, current: null, revision: 0, serverTime: NOW });
  });

  it('shows a preset by id', async () => {
    const response = await POST(request('POST', { presetId: 3 }));

    expect(response.status).toBe(200);
    expect((await response.json()).current).toEqual({ id: 1, text: '満潮きた', followFont: true, effect: null, timestamp: NOW });
    expect(await (await GET()).json()).toMatchObject({ current: { id: 1, text: '満潮きた' }, revision: 1 });
  });

  it('shows free text after normalizing it', async () => {
    await POST(request('POST', { presetId: 1 }));
    const data = await (await POST(request('POST', { text: '  ありがとう\nございます ' }))).json();

    expect(data.current).toEqual({ id: 2, text: 'ありがとう ございます', followFont: true, effect: null, timestamp: NOW });
  });

  it('shows free text without the common font when followFont is false', async () => {
    const data = await (await POST(request('POST', { text: 'ありがとう', followFont: false }))).json();

    expect(data.current).toMatchObject({ text: 'ありがとう', followFont: false });
  });

  it('returns 404 for an unknown preset', async () => {
    expect((await POST(request('POST', { presetId: 99 }))).status).toBe(404);
    expect((await (await GET()).json()).current).toBeNull();
  });

  it.each([[{}], [{ text: '' }], [{ text: 'あ'.repeat(31) }], [{ text: 1 }], [{ text: 'a', followFont: 'no' }]])('rejects %j', async (body) => {
    expect((await POST(request('POST', body))).status).toBe(400);
  });

  it('rejects requests that are not JSON', async () => {
    expect((await POST(request('POST', '{"presetId":1}', 'text/plain'))).status).toBe(415);
    expect((await PUT(request('PUT', '{"presets":[]}', 'text/plain'))).status).toBe(415);
    expect((await POST(request('POST', '{', 'application/json'))).status).toBe(400);
  });

  it('saves presets and uses them for showing', async () => {
    const presets = [{ id: 7, text: 'カンスト!', speak: true, followFont: false, display: true, chat: false }];
    const response = await PUT(request('PUT', { presets }));

    expect(response.status).toBe(200);
    expect((await (await GET()).json()).presets).toEqual(presets);
    expect((await (await POST(request('POST', { presetId: 7 }))).json()).current).toMatchObject({ text: 'カンスト!', followFont: false });
    expect((await POST(request('POST', { presetId: 1 }))).status).toBe(404);
  });

  it('rejects invalid presets without saving them', async () => {
    expect((await PUT(request('PUT', { presets: [{ id: 1, text: '', speak: true }] }))).status).toBe(400);
    expect((await (await GET()).json()).presets).toEqual(getDefaultTelopSettings().presets);
  });

  it('falls back to the default presets when the saved ones are invalid', async () => {
    setAppState(APP_STATE_KEYS.telop, { presets: 'broken' });
    expect((await (await GET()).json()).presets).toEqual(getDefaultTelopSettings().presets);
  });

  describe('reading aloud', () => {
    beforeEach(() => {
      setAppState(APP_STATE_KEYS.voice, { enabled: true, speakerId: 3, speakerName: 'ずんだもん', speedScale: 1, volumeScale: 1 });
    });

    it('queues presets that are read aloud', async () => {
      await POST(request('POST', { presetId: 1 })); // ナイス! (speak: true)
      await POST(request('POST', { presetId: 2 })); // カタパッド残った… (speak: false)

      expect(speechService.list().map((item) => item.text)).toEqual(['ナイス!']);
    });

    it('does not queue a preset when speak is false', async () => {
      const response = await POST(request('POST', { presetId: 1, speak: false })); // ナイス! (speak: true)

      expect((await response.json()).current.text).toBe('ナイス!');
      expect(speechService.list()).toEqual([]);
    });

    it('rejects a non-boolean speak for a preset', async () => {
      expect((await POST(request('POST', { presetId: 1, speak: 'no' }))).status).toBe(400);
      expect(speechService.list()).toEqual([]);
    });

    it('queues free text only when speak is true', async () => {
      await POST(request('POST', { text: '読まない' }));
      await POST(request('POST', { text: '読む', speak: true }));

      expect(speechService.list().map((item) => item.text)).toEqual(['読む']);
    });

    it('rejects a non-boolean speak', async () => {
      expect((await POST(request('POST', { text: 'a', speak: 'yes' }))).status).toBe(400);
    });

    it('shows the telop without queuing while speech is disabled', async () => {
      setAppState(APP_STATE_KEYS.voice, { enabled: false, speakerId: 3, speakerName: 'ずんだもん', speedScale: 1, volumeScale: 1 });
      const response = await POST(request('POST', { presetId: 1 }));

      expect(response.status).toBe(200);
      expect(speechService.list()).toEqual([]);
    });
  });

  describe('thanking for a follow', () => {
    beforeEach(() => {
      setAppState(APP_STATE_KEYS.voice, { enabled: true, speakerId: 3, speakerName: 'ずんだもん', speedScale: 1, volumeScale: 1 });
    });

    it('shows the follow telop with its effect and reads it aloud without the emoji', async () => {
      const response = await POST(request('POST', { event: 'follow' }));

      expect(response.status).toBe(200);
      expect((await response.json()).current).toEqual({ id: 1, text: FOLLOW_TELOP_TEXT, followFont: true, effect: 'follow', timestamp: NOW });
      expect(speechService.list().map((item) => item.text)).toEqual([FOLLOW_SPEECH_TEXT]);
    });

    it('shows follows in a row only once within the cooldown', async () => {
      await POST(request('POST', { event: 'follow' }));
      vi.mocked(Date.now).mockReturnValue(NOW + FOLLOW_TELOP_COOLDOWN_MS - 1);
      const response = await POST(request('POST', { event: 'follow' }));

      expect(response.status).toBe(200);
      expect((await response.json()).revision).toBe(1);
      expect(speechService.list()).toHaveLength(1);

      vi.mocked(Date.now).mockReturnValue(NOW + FOLLOW_TELOP_COOLDOWN_MS);
      expect((await (await POST(request('POST', { event: 'follow' }))).json()).revision).toBe(2);
      expect(speechService.list()).toHaveLength(2);
    });

    it('does not post the follow telop to Twitch chat', async () => {
      await POST(request('POST', { event: 'follow' }));

      expect((await (await GET(new NextRequest('http://localhost/api/telop?view=chat'))).json()).chatPosts).toEqual([]);
    });

    it('rejects an unknown event or an event combined with other fields', async () => {
      expect((await POST(request('POST', { event: 'raid' }))).status).toBe(400);
      expect((await POST(request('POST', { event: 'follow', text: 'a' }))).status).toBe(400);
      expect((await POST(request('POST', { event: 'follow', presetId: 1 }))).status).toBe(400);
      expect((await (await GET()).json()).current).toBeNull();
    });
  });

  describe('celebrating a salmon run record', () => {
    const celebration = { telop: '🎉 本日の最高記録を更新！\n金イクラ 38個', message: '本日の最高納品数を更新しました！38個' };

    beforeEach(() => {
      setAppState(APP_STATE_KEYS.voice, { enabled: true, speakerId: 3, speakerName: 'ずんだもん', speedScale: 1, volumeScale: 1 });
    });

    it('shows the telop with its effect and posts the message to chat instead of reading it aloud', async () => {
      telopService.showCelebration(celebration);

      expect((await (await GET()).json()).current).toEqual({ id: 1, text: celebration.telop, followFont: true, effect: 'record', timestamp: NOW });
      expect((await (await GET(new NextRequest('http://localhost/api/telop?view=chat'))).json()).chatPosts)
        .toEqual([{ id: 1, text: celebration.message, speak: true, picked: false, createdAt: NOW }]);
      expect(speechService.list()).toEqual([]);
    });

    it('reads the message aloud when the Twitch script does not pick it up', async () => {
      telopService.showCelebration(celebration);
      vi.mocked(Date.now).mockReturnValue(NOW + CHAT_PICKUP_TTL_MS);
      await GET();

      expect(speechService.list().map((item) => item.text)).toEqual([celebration.message]);
    });
  });

  describe('posting to Twitch chat', () => {
    const chatGet = async () => (await (await GET(new NextRequest('http://localhost/api/telop?view=chat'))).json()).chatPosts;
    const setPresets = (presets: unknown[]) => PUT(request('PUT', { presets }));

    beforeEach(async () => {
      setAppState(APP_STATE_KEYS.voice, { enabled: true, speakerId: 3, speakerName: 'ずんだもん', speedScale: 1, volumeScale: 1 });
      await setPresets([
        { id: 1, text: 'ナイス!!', speak: true, followFont: true, display: true, chat: true },
        { id: 2, text: 'おしい', speak: false, followFont: true, display: true, chat: true },
        { id: 3, text: 'ドンマイ', speak: true, followFont: true, display: true, chat: false },
        { id: 4, text: 'おつかれ', speak: true, followFont: true, display: false, chat: true },
      ]);
    });

    it('posts a comment-only preset without showing it on the overlay', async () => {
      await POST(request('POST', { presetId: 1 }));
      const data = await (await POST(request('POST', { presetId: 4 }))).json();

      expect(data.current).toMatchObject({ id: 1, text: 'ナイス!!' });
      expect(data.revision).toBe(1);
      expect((await chatGet()).map((p: { text: string }) => p.text)).toEqual(['ナイス!!', 'おつかれ']);
      expect(speechService.list()).toEqual([]);
    });

    it('reads a comment-only preset aloud when it cannot be written', async () => {
      await POST(request('POST', { presetId: 4 }));
      await PATCH(request('PATCH', { chatId: 1, status: 'picked' }));
      await PATCH(request('PATCH', { chatId: 1, status: 'failed' }));

      expect((await (await GET()).json()).current).toBeNull();
      expect(speechService.list().map((item) => item.text)).toEqual(['おつかれ']);
    });

    it('queues a chat post instead of reading the telop aloud', async () => {
      const data = await (await POST(request('POST', { presetId: 1 }))).json();

      expect(data.current.text).toBe('ナイス!!');
      expect(await chatGet()).toEqual([{ id: 1, text: 'ナイス!!', speak: true, picked: false, createdAt: NOW }]);
      expect(speechService.list()).toEqual([]);
    });

    it('does not queue presets without chat', async () => {
      await POST(request('POST', { presetId: 3 }));

      expect(await chatGet()).toEqual([]);
      expect(speechService.list().map((item) => item.text)).toEqual(['ドンマイ']);
    });

    it('does not expose chat posts in the normal response', async () => {
      await POST(request('POST', { presetId: 1 }));
      expect(await (await GET()).json()).not.toHaveProperty('chatPosts');
    });

    it('removes a sent post without reading it aloud', async () => {
      await POST(request('POST', { presetId: 1 }));
      expect((await PATCH(request('PATCH', { chatId: 1, status: 'picked' }))).status).toBe(200);
      expect((await PATCH(request('PATCH', { chatId: 1, status: 'sent' }))).status).toBe(200);

      expect(await chatGet()).toEqual([]);
      expect(speechService.list()).toEqual([]);
    });

    it('reads a failed post aloud only when the preset reads aloud', async () => {
      await POST(request('POST', { presetId: 1 }));
      await POST(request('POST', { presetId: 2 }));
      for (const chatId of [1, 2]) {
        await PATCH(request('PATCH', { chatId, status: 'picked' }));
        await PATCH(request('PATCH', { chatId, status: 'failed' }));
      }

      expect(await chatGet()).toEqual([]);
      expect(speechService.list().map((item) => item.text)).toEqual(['ナイス!!']);
    });

    it('does not read the post aloud when the telop was shown with speak: false', async () => {
      await POST(request('POST', { presetId: 1, speak: false }));
      await PATCH(request('PATCH', { chatId: 1, status: 'picked' }));
      await PATCH(request('PATCH', { chatId: 1, status: 'failed' }));

      expect(speechService.list()).toEqual([]);
    });

    it('reads aloud a post that was not picked up in time', async () => {
      await POST(request('POST', { presetId: 1 }));
      vi.spyOn(Date, 'now').mockReturnValue(NOW + CHAT_PICKUP_TTL_MS);

      expect(await chatGet()).toEqual([]);
      expect(speechService.list().map((item) => item.text)).toEqual(['ナイス!!']);
      expect((await PATCH(request('PATCH', { chatId: 1, status: 'picked' }))).status).toBe(404);
    });

    it('keeps a picked post until the result arrives, then drops it silently', async () => {
      await POST(request('POST', { presetId: 1 }));
      await PATCH(request('PATCH', { chatId: 1, status: 'picked' }));
      vi.spyOn(Date, 'now').mockReturnValue(NOW + CHAT_PICKUP_TTL_MS);
      expect(await chatGet()).toMatchObject([{ id: 1, picked: true }]);

      vi.spyOn(Date, 'now').mockReturnValue(NOW + CHAT_RESULT_TTL_MS);
      expect(await chatGet()).toEqual([]);
      expect(speechService.list()).toEqual([]);
    });

    it('accepts a result only for a picked post', async () => {
      await POST(request('POST', { presetId: 1 }));

      expect((await PATCH(request('PATCH', { chatId: 1, status: 'sent' }))).status).toBe(409);
      expect(await chatGet()).toMatchObject([{ id: 1, picked: false }]);
    });

    it.each([[{}], [{ chatId: '1', status: 'sent' }], [{ chatId: 1, status: 'done' }]])('rejects %j', async (body) => {
      expect((await PATCH(request('PATCH', body))).status).toBe(400);
    });

    it('returns 404 for an unknown post and 415 for non-JSON', async () => {
      expect((await PATCH(request('PATCH', { chatId: 9, status: 'sent' }))).status).toBe(404);
      expect((await PATCH(request('PATCH', '{"chatId":1,"status":"sent"}', 'text/plain'))).status).toBe(415);
    });
  });
});
