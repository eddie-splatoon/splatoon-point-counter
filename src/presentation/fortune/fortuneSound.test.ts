// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

import { FORTUNE_DISPLAY_MS, FORTUNE_SHAKE_MS, FORTUNES } from '@/domain/fortune/fortune';

import { FORTUNE_NOTES, playFortuneSound } from './fortuneSound';

/** 予約された音の時刻だけを記録する AudioContext の代わり */
function fakeContext() {
  const starts: number[] = [];
  const stops: number[] = [];
  const masterGain = { value: 1 };
  const param = () => ({ value: 0, setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() });
  const node = (extra: object = {}) => ({ connect: vi.fn((next: unknown) => next), ...extra });
  const source = (extra: object = {}) => node({ start: (at: number) => starts.push(at), stop: (at: number) => stops.push(at), ...extra });
  let gains = 0;
  const ctx = {
    sampleRate: 8000,
    destination: node(),
    // 最初の gain が全体の音量
    createGain: () => node({ gain: gains++ === 0 ? masterGain : param() }),
    createOscillator: () => source({ frequency: param() }),
    createBufferSource: () => source(),
    createBiquadFilter: () => node({ frequency: param(), Q: param() }),
    createBuffer: (_channels: number, length: number) => ({ getChannelData: () => new Float32Array(length) }),
  };
  return { ctx: ctx as unknown as AudioContext, starts, stops, masterGain };
}

describe('playFortuneSound', () => {
  it.each(FORTUNES.map((f) => [f.label, f.id] as const))('schedules the shake, a pause, then the result for %s', (_, id) => {
    const { ctx, starts, stops, masterGain } = fakeContext();
    playFortuneSound(ctx, id, 0.3, 10);
    const reveal = 10 + FORTUNE_SHAKE_MS / 1000;

    expect(masterGain.value).toBe(0.3);
    expect(Math.min(...starts)).toBeGreaterThanOrEqual(10);
    // 振り終わったら棒が出る音だけが鳴り、結果の前は静かになる
    expect(starts.filter((at) => at > reveal - 0.5 && at < reveal)).toEqual([expect.closeTo(reveal - 0.4)]);
    expect(starts.filter((at) => at >= reveal)).toHaveLength(FORTUNE_NOTES[id].length);
    expect(Math.max(...stops)).toBeLessThan(10 + FORTUNE_DISPLAY_MS / 1000);
  });
});
