// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { fortuneService, salmonSchedule, speechService } from '@/composition/container';
import { resetForTest } from '@/composition/testing';
import { DEFAULT_FORTUNE_SETTINGS, FORTUNE_DISPLAY_MS, FORTUNE_LEAD_MS, FORTUNE_MAX_WAITING, FORTUNE_USER_INTERVAL_MS } from '@/domain/fortune/fortune';
import { getDefaultVoiceSettings } from '@/domain/speech/voice';
import { APP_STATE_KEYS, setAppState } from '@/infrastructure/sqlite/appState';

const { draw, drawTest, getData, getSettings, removeByMessage, removeByUser, saveSettings } = fortuneService;
const T = 1_700_000_000_000;

beforeEach(() => {
  resetForTest();
  vi.spyOn(Date, 'now').mockReturnValue(T);
  // 外部のスケジュール API につながない
  vi.spyOn(salmonSchedule, 'peek').mockReturnValue(null);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('draw', () => {
  it('draws a fortune that starts shortly after, and drops it when it is over', () => {
    expect(draw({ userId: '1', userName: 'エディ' }, T, () => 0)).toEqual({ result: 'queued', fortune: 'daikichi' });
    const { draws, soundVolume, serverTime } = getData(T);
    expect({ soundVolume, serverTime }).toEqual({ soundVolume: DEFAULT_FORTUNE_SETTINGS.soundVolume, serverTime: T });
    expect(draws).toEqual([{
      id: T, userName: 'エディ', fortune: 'daikichi', message: '満潮WAVEで金イクラがザクザク。自己ベスト更新の予感がします', startAt: T + FORTUNE_LEAD_MS,
    }]);
    expect(getData(T + FORTUNE_LEAD_MS + FORTUNE_DISPLAY_MS - 1).draws).toHaveLength(1);
    expect(getData(T + FORTUNE_LEAD_MS + FORTUNE_DISPLAY_MS).draws).toEqual([]);
  });

  it('names a weapon supplied in the current shift', () => {
    const shift = (startTime: number, weapon: string) =>
      ({ kind: 'regular' as const, startTime, endTime: startTime + 1000, stage: { name: '', image: '' }, weapons: [{ name: weapon, image: '' }] });
    vi.mocked(salmonSchedule.peek).mockReturnValue({ entries: [shift(T - 1000, 'わかばシューター'), shift(T, 'リッター4K')], fetchedAt: T });
    // 大吉の 5 番目（{weapon} のある文章）を引く
    const randoms = [0, 0.2];
    draw({ userId: '1', userName: 'エディ' }, T, () => randoms.shift() ?? 0);
    expect(getData(T).draws[0].message).toContain('ラッキーブキはリッター4Kです');
    vi.mocked(salmonSchedule.peek).mockReturnValue(null);
  });

  it('shows the draws one after another, and gives up when too many are waiting', () => {
    for (let i = 0; i <= FORTUNE_MAX_WAITING; i++) expect(draw({ userId: `${i}`, userName: `${i}さん` }, T).result).toBe('queued');
    expect(getData(T).draws.map((d) => d.startAt - T - FORTUNE_LEAD_MS))
      .toEqual(Array.from({ length: FORTUNE_MAX_WAITING + 1 }, (_, i) => i * FORTUNE_DISPLAY_MS));

    expect(draw({ userId: 'late', userName: '遅れた人' }, T)).toEqual({ result: 'busy', fortune: null });
    // 引けなかった人は、空いたらすぐに引ける
    expect(draw({ userId: 'late', userName: '遅れた人' }, T + FORTUNE_LEAD_MS + FORTUNE_DISPLAY_MS).result).toBe('queued');
  });

  it('limits the same person to once a minute', () => {
    draw({ userId: '1', userName: 'エディ' }, T);
    expect(draw({ userId: '1', userName: 'エディ' }, T + FORTUNE_USER_INTERVAL_MS - 1)).toEqual({ result: 'throttled', fortune: null });
    expect(draw({ userId: '2', userName: 'ほかの人' }, T + 1).result).toBe('queued');
    expect(draw({ userId: '1', userName: 'エディ' }, T + FORTUNE_USER_INTERVAL_MS).result).toBe('queued');
  });

  it('does not repeat a message of the same fortune until all of them have been shown', () => {
    const messages = Array.from({ length: 21 }, (_, i) => {
      const now = T + i * FORTUNE_USER_INTERVAL_MS;
      draw({ userId: '1', userName: 'エディ' }, now, () => 0);
      return getData(now).draws[0].message;
    });
    expect(new Set(messages.slice(0, 20)).size).toBe(20);
    expect(messages[20]).toBe(messages[0]);
  });

  it('holds the speech until the draw starts', () => {
    speechService.saveSettings({ ...getDefaultVoiceSettings(), enabled: true, speakerId: 3, speakerName: 'ずんだもん' });
    draw({ userId: '1', userName: 'エディ' }, T, () => 0);
    draw({ userId: '2', userName: 'ほかの人' }, T, () => 0);
    expect(speechService.listReady(T)).toEqual([]);
    expect(speechService.listReady(T + FORTUNE_LEAD_MS).map((s) => s.text))
      .toEqual(['エディさんの今日の運勢は、だいきちです。満潮ウェーブで金イクラがザクザク。自己ベスト更新の予感がします']);
    expect(speechService.listReady(T + FORTUNE_LEAD_MS + FORTUNE_DISPLAY_MS)).toHaveLength(2);
  });

  it('does nothing when disabled', () => {
    saveSettings({ enabled: false, soundVolume: 0.2 });
    expect(draw({ userId: '1', userName: 'エディ' }, T)).toEqual({ result: 'disabled', fortune: null });
    expect(getData(T)).toEqual({ draws: [], soundVolume: 0.2, serverTime: T });
  });
});

describe('taking back draws', () => {
  const names = () => getData(T).draws.map((d) => d.userName);
  const spoken = () => speechService.list(T).map((s) => s.text.split('さん')[0]);

  beforeEach(() => {
    speechService.saveSettings({ ...getDefaultVoiceSettings(), enabled: true, speakerId: 3, speakerName: 'ずんだもん' });
    ['一人目', '二人目', '三人目'].forEach((userName, i) => draw({ userId: `${i + 1}`, userName, messageId: `m${i + 1}` }, T));
  });

  it('drops the draws and the speech of a banned user', () => {
    expect(removeByUser('2')).toBe(true);
    expect(names()).toEqual(['一人目', '三人目']);
    expect(spoken()).toEqual(['一人目', '三人目']);
    expect(removeByUser('2')).toBe(false);
  });

  it('drops the draw of a deleted message, even while it is being shown', () => {
    expect(removeByMessage('m1')).toBe(true);
    expect(names()).toEqual(['二人目', '三人目']);
    expect(spoken()).toEqual(['二人目', '三人目']);
  });

  it('drops everything when turned off, but not when only the volume changes', () => {
    saveSettings({ enabled: true, soundVolume: 0.1 });
    expect(names()).toHaveLength(3);
    saveSettings({ enabled: false, soundVolume: 0.1 });
    expect(names()).toEqual([]);
    expect(spoken()).toEqual([]);
  });

  it('does not take back the test draws or the draws without a message id', () => {
    drawTest('kichi', T);
    draw({ userId: '4', userName: '四人目' }, T);
    expect(removeByMessage('')).toBe(false);
    expect(names()).toHaveLength(5);
  });
});

describe('drawTest', () => {
  it('draws the chosen fortune without the limit, even when disabled', () => {
    saveSettings({ enabled: false, soundVolume: 1 });
    expect(drawTest('daikyo', T)).toEqual({ result: 'queued', fortune: 'daikyo' });
    expect(drawTest(null, T, () => 0)).toEqual({ result: 'queued', fortune: 'daikichi' });
    expect(getData(T).draws.map((d) => [d.userName, d.fortune])).toEqual([['テスト', 'daikyo'], ['テスト', 'daikichi']]);
  });
});

describe('getSettings', () => {
  it('returns the defaults when nothing valid is saved', () => {
    expect(getSettings()).toEqual(DEFAULT_FORTUNE_SETTINGS);
    setAppState(APP_STATE_KEYS.salmonFortune, { enabled: 'yes' });
    expect(getSettings()).toEqual(DEFAULT_FORTUNE_SETTINGS);
  });
});
