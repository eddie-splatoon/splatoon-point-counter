import { act, renderHook } from '@testing-library/react';
import axios from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FortuneData } from '@/application/fortune/dto';

import { playFortuneSound } from '../lib/fortuneSound';

import { useFortuneSound } from './useFortuneSound';

vi.mock('axios');
vi.mock('../lib/fortuneSound', () => ({ playFortuneSound: vi.fn() }));
const mockedAxios = vi.mocked(axios);
const mockedPlay = vi.mocked(playFortuneSound);

const NOW = 1_700_000_000_000;
let data: FortuneData;
let poll: (() => Promise<void>) | undefined;
let resume: () => Promise<void>;
let state: AudioContextState;

class FakeAudioContext {
  currentTime = 5;
  get state() {
    return state;
  }
  resume = () => resume();
  close = vi.fn(async () => {});
}

const draw = (id: number, startAt: number) => ({ id, userName: 'エディ', fortune: 'kichi' as const, message: 'テスト', startAt });

const open = async () => {
  await act(async () => {
    renderHook(() => useFortuneSound());
  });
};

beforeEach(() => {
  vi.clearAllMocks();
  data = { draws: [], soundVolume: 0.5, serverTime: NOW };
  state = 'running';
  resume = async () => {};
  mockedAxios.get.mockImplementation(async () => ({ data, status: 200 }));
  vi.stubGlobal('AudioContext', FakeAudioContext);
  vi.spyOn(global, 'setInterval').mockImplementation(((fn: () => Promise<void>) => {
    poll = fn;
    return 0;
  }) as unknown as typeof setInterval);
  vi.spyOn(Date, 'now').mockReturnValue(NOW + 60_000);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('useFortuneSound', () => {
  it('plays each new draw once, at its start time by the server clock', async () => {
    await open();
    const draws = [draw(1, NOW + 700), draw(2, NOW + 12_700)];
    data = { draws, soundVolume: 0.5, serverTime: NOW };
    await act(async () => poll?.());
    await act(async () => poll?.());
    // 順番待ちのものは、始まる少し前になってから鳴らす
    expect(mockedPlay.mock.calls.map(([, fortune, volume, at]) => [fortune, volume, at])).toEqual([['kichi', 0.5, 5.7]]);
    data = { draws, soundVolume: 0.5, serverTime: NOW + 11_700 };
    await act(async () => poll?.());
    await act(async () => poll?.());
    expect(mockedPlay.mock.calls.map(([, fortune, volume, at]) => [fortune, volume, at])).toEqual([['kichi', 0.5, 5.7], ['kichi', 0.5, 6]]);
  });

  it('does not play what had already started when the page opened, but plays what is still waiting', async () => {
    data = { draws: [draw(1, NOW - 11_000), draw(2, NOW + 1_000)], soundVolume: 0.5, serverTime: NOW };
    await open();
    expect(mockedPlay).toHaveBeenCalledTimes(1);
    expect(mockedPlay.mock.calls[0][3]).toBe(6);
  });

  it('stays silent when the volume is 0', async () => {
    await open();
    data = { draws: [draw(1, NOW + 700)], soundVolume: 0, serverTime: NOW };
    await act(async () => poll?.());
    expect(mockedPlay).not.toHaveBeenCalled();
  });

  it('skips the sound when the browser allowed it too late', async () => {
    await open();
    state = 'suspended';
    resume = async () => {
      vi.mocked(Date.now).mockReturnValue(NOW + 65_000);
    };
    data = { draws: [draw(1, NOW + 700)], soundVolume: 0.5, serverTime: NOW };
    await act(async () => poll?.());
    expect(mockedPlay).not.toHaveBeenCalled();
  });

  it('keeps polling after a failure', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mockedAxios.get.mockRejectedValueOnce(new Error('down'));
    await open();
    expect(warn).toHaveBeenCalled();
    data = { draws: [draw(1, NOW + 700)], soundVolume: 0.5, serverTime: NOW };
    await act(async () => poll?.());
    expect(mockedPlay).toHaveBeenCalledTimes(1);
  });
});
