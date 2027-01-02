// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { speechService } from '@/composition/container';
import { memory } from '@/composition/state';
import { resetForTest } from '@/composition/testing';
import { MAX_SPEECH_QUEUE, SPEECH_TTL_MS, getDefaultVoiceSettings } from '@/domain/speech/voice';
import { APP_STATE_KEYS, setAppState } from '@/infrastructure/sqlite/appState';

const { loadSettings, saveSettings, enqueue, list, listReady, audioOf } = speechService;
const enabled = { ...getDefaultVoiceSettings(), enabled: true, speakerId: 3, speakerName: 'ずんだもん' };
const NOW = 1_700_000_000_000;

beforeEach(() => {
  resetForTest();
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('loadSettings', () => {
  it('returns the defaults when nothing is saved', () => {
    expect(loadSettings()).toEqual(getDefaultVoiceSettings());
  });

  it('shows the credit for settings saved before showCredit was added', () => {
    setAppState(APP_STATE_KEYS.voice, { enabled: true, speakerId: 3, speakerName: 'ずんだもん', speedScale: 1, volumeScale: 1 });
    expect(loadSettings()).toEqual({ ...enabled, showCredit: true });
  });

  it('keeps a saved showCredit', () => {
    saveSettings({ ...enabled, showCredit: false });
    expect(loadSettings().showCredit).toBe(false);
  });
});

describe('speech queue', () => {
  it('does not enqueue while speech is disabled', () => {
    expect(enqueue('ナイス!')).toBeNull();
    expect(list()).toEqual([]);
  });

  it('does not enqueue without a speaker', () => {
    saveSettings({ ...enabled, speakerId: null });
    expect(enqueue('ナイス!')).toBeNull();
  });

  it('enqueues normalized text with increasing ids', () => {
    saveSettings(enabled);
    expect(enqueue(' ナイス! ')).toEqual({ id: NOW, text: 'ナイス!', createdAt: NOW });
    expect(enqueue('ヘルプ感謝')?.id).toBe(NOW + 1);
    expect(list().find((item) => item.id === NOW + 1)?.text).toBe('ヘルプ感謝');
    expect(enqueue('  ')).toBeNull();
  });

  it('drops old items', () => {
    saveSettings(enabled);
    enqueue('古い');
    vi.mocked(Date.now).mockReturnValue(NOW + SPEECH_TTL_MS);
    enqueue('新しい');
    expect(list().map((item) => item.text)).toEqual(['新しい']);
    expect(list().find((item) => item.id === NOW)).toBeUndefined();
  });

  it('holds a scheduled item until its start time, and counts its lifetime from there', () => {
    saveSettings(enabled);
    enqueue('あとで', NOW + 5_000);
    enqueue('いま');
    expect(listReady(NOW).map((item) => item.text)).toEqual(['いま']);
    expect(listReady(NOW + 5_000).map((item) => item.text)).toEqual(['あとで', 'いま']);
    expect(listReady(NOW + SPEECH_TTL_MS).map((item) => item.text)).toEqual(['あとで']);
    expect(listReady(NOW + 5_000 + SPEECH_TTL_MS)).toEqual([]);
  });

  it('starts ids from the current time so they keep increasing after a server restart', () => {
    saveSettings(enabled);
    enqueue('再起動前');
    memory.speechQueue.clear();
    vi.mocked(Date.now).mockReturnValue(NOW + 5_000);

    expect(enqueue('再起動後')?.id).toBe(NOW + 5_000);
  });

  it('keeps at most the maximum number of items', () => {
    saveSettings(enabled);
    for (let i = 0; i < MAX_SPEECH_QUEUE + 5; i++) enqueue(`${i}`);
    const items = list();
    expect(items).toHaveLength(MAX_SPEECH_QUEUE);
    expect(items[0].text).toBe('5');
  });
});

describe('audioOf', () => {
  it('synthesizes each queued item only once', async () => {
    saveSettings(enabled);
    const item = enqueue('ナイス')!;
    const fetchMock = vi.fn(async (url: string) => url.includes('/audio_query') ? Response.json({}) : new Response(new Uint8Array([1])));
    vi.stubGlobal('fetch', fetchMock);

    await Promise.all([audioOf(item.id), audioOf(item.id)]);
    await audioOf(item.id);

    expect(fetchMock).toHaveBeenCalledTimes(2); // audio_query と synthesis を1回ずつ
  });

  it('synthesizes again after a failure', async () => {
    saveSettings(enabled);
    const item = enqueue('ナイス')!;
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('fetch failed'); }));
    await expect(audioOf(item.id)).rejects.toThrow();

    vi.stubGlobal('fetch', vi.fn(async (url: string) => url.includes('/audio_query') ? Response.json({}) : new Response(new Uint8Array([9]))));
    expect(new Uint8Array(await audioOf(item.id) as ArrayBuffer)).toEqual(new Uint8Array([9]));
  });
});
