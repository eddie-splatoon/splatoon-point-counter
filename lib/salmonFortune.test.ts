// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  DEFAULT_FORTUNE_SETTINGS,
  FORTUNE_DISPLAY_MS,
  FORTUNE_LEAD_MS,
  FORTUNE_MAX_WAITING,
  FORTUNE_USER_INTERVAL_MS,
} from '@/domain/fortune/fortune';
import { getDefaultVoiceSettings } from '@/domain/speech/voice';
import { setAppState } from '@/infrastructure/sqlite/appState';
import { __TEST_ONLY_setDb, openDb } from '@/infrastructure/sqlite/connection';

import {
  __TEST_ONLY_resetSalmonFortune,
  drawFortune,
  drawTestFortune,
  FORTUNE_STATE_KEY,
  getFortuneData,
  loadFortuneSettings,
  removeFortuneByMessage,
  removeFortuneByUser,
  saveFortuneSettings,
} from './salmonFortune';
import { peekSalmonSchedule } from './salmonScheduleFetch';
import { __TEST_ONLY_resetSpeechQueue, listReadySpeech, listSpeech, VOICE_STATE_KEY } from './speech';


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
    expect(drawFortune({ userId: '1', userName: 'エディ' }, T, () => 0)).toEqual({ result: 'queued', fortune: 'daikichi' });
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
    drawFortune({ userId: '1', userName: 'エディ' }, T, () => randoms.shift() ?? 0);
    expect(getFortuneData(T).draws[0].message).toContain('ラッキーブキはリッター4Kです');
    vi.mocked(peekSalmonSchedule).mockReturnValue(null);
  });

  it('shows the draws one after another, and gives up when too many are waiting', () => {
    for (let i = 0; i <= FORTUNE_MAX_WAITING; i++) expect(drawFortune({ userId: `${i}`, userName: `${i}さん` }, T).result).toBe('queued');
    expect(getFortuneData(T).draws.map((d) => d.startAt - T - FORTUNE_LEAD_MS))
      .toEqual(Array.from({ length: FORTUNE_MAX_WAITING + 1 }, (_, i) => i * FORTUNE_DISPLAY_MS));

    expect(drawFortune({ userId: 'late', userName: '遅れた人' }, T)).toEqual({ result: 'busy', fortune: null });
    // 引けなかった人は、空いたらすぐに引ける
    expect(drawFortune({ userId: 'late', userName: '遅れた人' }, T + FORTUNE_LEAD_MS + FORTUNE_DISPLAY_MS).result).toBe('queued');
  });

  it('limits the same person to once a minute', () => {
    drawFortune({ userId: '1', userName: 'エディ' }, T);
    expect(drawFortune({ userId: '1', userName: 'エディ' }, T + FORTUNE_USER_INTERVAL_MS - 1)).toEqual({ result: 'throttled', fortune: null });
    expect(drawFortune({ userId: '2', userName: 'ほかの人' }, T + 1).result).toBe('queued');
    expect(drawFortune({ userId: '1', userName: 'エディ' }, T + FORTUNE_USER_INTERVAL_MS).result).toBe('queued');
  });

  it('does not repeat a message of the same fortune until all of them have been shown', () => {
    const messages = Array.from({ length: 21 }, (_, i) => {
      const now = T + i * FORTUNE_USER_INTERVAL_MS;
      drawFortune({ userId: '1', userName: 'エディ' }, now, () => 0);
      return getFortuneData(now).draws[0].message;
    });
    expect(new Set(messages.slice(0, 20)).size).toBe(20);
    expect(messages[20]).toBe(messages[0]);
  });

  it('holds the speech until the draw starts', () => {
    setAppState(VOICE_STATE_KEY, { ...getDefaultVoiceSettings(), enabled: true, speakerId: 3, speakerName: 'ずんだもん' });
    drawFortune({ userId: '1', userName: 'エディ' }, T, () => 0);
    drawFortune({ userId: '2', userName: 'ほかの人' }, T, () => 0);
    expect(listReadySpeech(T)).toEqual([]);
    expect(listReadySpeech(T + FORTUNE_LEAD_MS).map((s) => s.text))
      .toEqual(['エディさんの今日の運勢は、だいきちです。満潮ウェーブで金イクラがザクザク。自己ベスト更新の予感がします']);
    expect(listReadySpeech(T + FORTUNE_LEAD_MS + FORTUNE_DISPLAY_MS)).toHaveLength(2);
  });

  it('does nothing when disabled', () => {
    saveFortuneSettings({ enabled: false, soundVolume: 0.2 });
    expect(drawFortune({ userId: '1', userName: 'エディ' }, T)).toEqual({ result: 'disabled', fortune: null });
    expect(getFortuneData(T)).toEqual({ draws: [], soundVolume: 0.2, serverTime: T });
  });
});

describe('taking back draws', () => {
  const names = () => getFortuneData(T).draws.map((d) => d.userName);
  const spoken = () => listSpeech(T).map((s) => s.text.split('さん')[0]);

  beforeEach(() => {
    setAppState(VOICE_STATE_KEY, { ...getDefaultVoiceSettings(), enabled: true, speakerId: 3, speakerName: 'ずんだもん' });
    ['一人目', '二人目', '三人目'].forEach((userName, i) => drawFortune({ userId: `${i + 1}`, userName, messageId: `m${i + 1}` }, T));
  });

  it('drops the draws and the speech of a banned user', () => {
    expect(removeFortuneByUser('2')).toBe(true);
    expect(names()).toEqual(['一人目', '三人目']);
    expect(spoken()).toEqual(['一人目', '三人目']);
    expect(removeFortuneByUser('2')).toBe(false);
  });

  it('drops the draw of a deleted message, even while it is being shown', () => {
    expect(removeFortuneByMessage('m1')).toBe(true);
    expect(names()).toEqual(['二人目', '三人目']);
    expect(spoken()).toEqual(['二人目', '三人目']);
  });

  it('drops everything when turned off, but not when only the volume changes', () => {
    saveFortuneSettings({ enabled: true, soundVolume: 0.1 });
    expect(names()).toHaveLength(3);
    saveFortuneSettings({ enabled: false, soundVolume: 0.1 });
    expect(names()).toEqual([]);
    expect(spoken()).toEqual([]);
  });

  it('does not take back the test draws or the draws without a message id', () => {
    drawTestFortune('kichi', T);
    drawFortune({ userId: '4', userName: '四人目' }, T);
    expect(removeFortuneByMessage('')).toBe(false);
    expect(names()).toHaveLength(5);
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
