// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

import { getDefaultVoiceSettings } from '@/domain/speech/voice';

import { MAX_WAV_BYTES, voicevoxClient } from './voicevoxClient';

const { speakers, synthesize } = voicevoxClient;
const enabled = { ...getDefaultVoiceSettings(), enabled: true, speakerId: 3, speakerName: 'ずんだもん' };

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('VOICEVOX', () => {
  it('fetches speakers', async () => {
    const fetchMock = vi.fn(async () => Response.json([{ name: 'ずんだもん', styles: [{ name: 'ノーマル', id: 3 }] }]));
    vi.stubGlobal('fetch', fetchMock);

    expect(await speakers()).toEqual([{ name: 'ずんだもん', styles: [{ id: 3, name: 'ノーマル' }] }]);
    expect(fetchMock).toHaveBeenCalledWith('http://localhost:50021/speakers', expect.objectContaining({ signal: expect.any(AbortSignal) }));
  });

  it('synthesizes with the speed and volume from the settings', async () => {
    const fetchMock = vi.fn(async (url: string) => url.includes('/audio_query')
      ? Response.json({ speedScale: 1, volumeScale: 1, pitchScale: 0 })
      : new Response(new Uint8Array([1, 2, 3])));
    vi.stubGlobal('fetch', fetchMock);

    const wav = await synthesize('ナイス & 感謝', { ...enabled, speedScale: 1.5, volumeScale: 0.5 });

    expect(new Uint8Array(wav)).toEqual(new Uint8Array([1, 2, 3]));
    expect(fetchMock.mock.calls[0][0]).toBe('http://localhost:50021/audio_query?text=%E3%83%8A%E3%82%A4%E3%82%B9%20%26%20%E6%84%9F%E8%AC%9D&speaker=3');
    const [synthesisUrl, init] = fetchMock.mock.calls[1] as unknown as [string, RequestInit];
    expect(synthesisUrl).toBe('http://localhost:50021/synthesis?speaker=3');
    expect(JSON.parse(String(init.body))).toEqual({ speedScale: 1.5, volumeScale: 0.5, pitchScale: 0 });
  });

  it('throws when VOICEVOX returns an error', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('error', { status: 500 })));
    await expect(speakers()).rejects.toThrow('500');
  });

  it('rejects a wav larger than the limit', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => url.includes('/audio_query')
      ? Response.json({})
      : new Response('x', { headers: { 'Content-Length': String(MAX_WAV_BYTES + 1) } })));

    await expect(synthesize('ナイス', enabled)).rejects.toThrow('too large');
  });

  it('rejects an unexpected audio query', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json([1, 2])));
    await expect(synthesize('ナイス', enabled)).rejects.toThrow('unexpected audio query');
  });
});
