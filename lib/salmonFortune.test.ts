// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __TEST_ONLY_setDb, openDb, setAppState } from './db';
import {
  __TEST_ONLY_resetSalmonFortune,
  drawFortune,
  drawTestFortune,
  FORTUNE_STATE_KEY,
  getFortuneData,
  loadFortuneSettings,
  saveFortuneSettings,
} from './salmonFortune';
import {
  DEFAULT_FORTUNE_SETTINGS,
  FORTUNE_DISPLAY_MS,
  FORTUNE_LEAD_MS,
  FORTUNE_MAX_WAITING,
  FORTUNE_USER_INTERVAL_MS,
} from './salmonFortuneTypes';
import { peekSalmonSchedule } from './salmonScheduleFetch';
import { __TEST_ONLY_resetSpeechQueue, listReadySpeech, VOICE_STATE_KEY } from './speech';
import { getDefaultVoiceSettings } from './voiceTypes';

// 外部のスケジュール API につながない
vi.mock('./salmonScheduleFetch', () => ({ peekSalmonSchedule: vi.fn(() => null) }));

const T = 1_700_000_000_000;

beforeEach(() => {
  __TEST_ONLY_setDb(openDb(':memory:'));
  vi.spyOn(Date, 'now').mockReturnValue(T);
  __TEST_ONLY_resetSalmonFortune();
  __TEST_ONLY_resetSpeechQueue();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('drawFortune', () => {
  it('draws a fortune that starts shortly after, and drops it when it is over', () => {
    expect(drawFortune('1', 'エディ', T, () => 0)).toEqual({ result: 'queued', fortune: 'daikichi' });
    const { draws, soundVolume, serverTime } = getFortuneData(T);
    expect({ soundVolume, serverTime }).toEqual({ soundVolume: DEFAULT_FORTUNE_SETTINGS.soundVolume, serverTime: T });
    expect(draws).toEqual([{
      id: T, userName: 'エディ', fortune: 'daikichi', message: '満潮WAVEで金イクラがザクザク。自己ベスト更新の予感がします', startAt: T + FORTUNE_LEAD_MS,
    }]);
    expect(getFortuneData(T + FORTUNE_LEAD_MS + FORTUNE_DISPLAY_MS - 1).draws).toHaveLength(1);
    expect(getFortuneData(T + FORTUNE_LEAD_MS + FORTUNE_DISPLAY_MS).draws).toEqual([]);
  });

  it('names a weapon supplied in the current shift', () => {
    const shift = (startTime: number, weapon: string) =>
      ({ kind: 'regular' as const, startTime, endTime: startTime + 1000, stage: { name: '', image: '' }, weapons: [{ name: weapon, image: '' }] });
    vi.mocked(peekSalmonSchedule).mockReturnValue({ entries: [shift(T - 1000, 'わかばシューター'), shift(T, 'リッター4K')], fetchedAt: T });
    // 大吉の 5 番目（{weapon} のある文章）を引く
    const randoms = [0, 0.2];
    drawFortune('1', 'エディ', T, () => randoms.shift() ?? 0);
    expect(getFortuneData(T).draws[0].message).toContain('ラッキーブキはリッター4Kです');
    vi.mocked(peekSalmonSchedule).mockReturnValue(null);
  });

  it('shows the draws one after another, and gives up when too many are waiting', () => {
    for (let i = 0; i <= FORTUNE_MAX_WAITING; i++) expect(drawFortune(`${i}`, `${i}さん`, T).result).toBe('queued');
    expect(getFortuneData(T).draws.map((d) => d.startAt - T - FORTUNE_LEAD_MS))
      .toEqual(Array.from({ length: FORTUNE_MAX_WAITING + 1 }, (_, i) => i * FORTUNE_DISPLAY_MS));

    expect(drawFortune('late', '遅れた人', T)).toEqual({ result: 'busy', fortune: null });
    // 引けなかった人は、空いたらすぐに引ける
    expect(drawFortune('late', '遅れた人', T + FORTUNE_LEAD_MS + FORTUNE_DISPLAY_MS).result).toBe('queued');
  });

  it('limits the same person to once a minute', () => {
    drawFortune('1', 'エディ', T);
    expect(drawFortune('1', 'エディ', T + FORTUNE_USER_INTERVAL_MS - 1)).toEqual({ result: 'throttled', fortune: null });
    expect(drawFortune('2', 'ほかの人', T + 1).result).toBe('queued');
    expect(drawFortune('1', 'エディ', T + FORTUNE_USER_INTERVAL_MS).result).toBe('queued');
  });

  it('does not repeat a message of the same fortune until all of them have been shown', () => {
    const messages = Array.from({ length: 21 }, (_, i) => {
      const now = T + i * FORTUNE_USER_INTERVAL_MS;
      drawFortune('1', 'エディ', now, () => 0);
      return getFortuneData(now).draws[0].message;
    });
    expect(new Set(messages.slice(0, 20)).size).toBe(20);
    expect(messages[20]).toBe(messages[0]);
  });

  it('holds the speech until the draw starts', () => {
    setAppState(VOICE_STATE_KEY, { ...getDefaultVoiceSettings(), enabled: true, speakerId: 3, speakerName: 'ずんだもん' });
    drawFortune('1', 'エディ', T, () => 0);
    drawFortune('2', 'ほかの人', T, () => 0);
    expect(listReadySpeech(T)).toEqual([]);
    expect(listReadySpeech(T + FORTUNE_LEAD_MS).map((s) => s.text))
      .toEqual(['エディさんの今日の運勢は、だいきちです。満潮ウェーブで金イクラがザクザク。自己ベスト更新の予感がします']);
    expect(listReadySpeech(T + FORTUNE_LEAD_MS + FORTUNE_DISPLAY_MS)).toHaveLength(2);
  });

  it('does nothing when disabled', () => {
    saveFortuneSettings({ enabled: false, soundVolume: 0.2 });
    expect(drawFortune('1', 'エディ', T)).toEqual({ result: 'disabled', fortune: null });
    expect(getFortuneData(T)).toEqual({ draws: [], soundVolume: 0.2, serverTime: T });
  });
});

describe('drawTestFortune', () => {
  it('draws the chosen fortune without the limit, even when disabled', () => {
    saveFortuneSettings({ enabled: false, soundVolume: 1 });
    expect(drawTestFortune('daikyo', T)).toEqual({ result: 'queued', fortune: 'daikyo' });
    expect(drawTestFortune(null, T, () => 0)).toEqual({ result: 'queued', fortune: 'daikichi' });
    expect(getFortuneData(T).draws.map((d) => [d.userName, d.fortune])).toEqual([['テスト', 'daikyo'], ['テスト', 'daikichi']]);
  });
});

describe('loadFortuneSettings', () => {
  it('returns the defaults when nothing valid is saved', () => {
    expect(loadFortuneSettings()).toEqual(DEFAULT_FORTUNE_SETTINGS);
    setAppState(FORTUNE_STATE_KEY, { enabled: 'yes' });
    expect(loadFortuneSettings()).toEqual(DEFAULT_FORTUNE_SETTINGS);
  });
});
