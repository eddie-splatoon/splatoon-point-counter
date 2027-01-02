// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { SALMON_BOSSES } from '@/domain/salmon/bosses';
import { SalmonScheduleEntry } from '@/domain/salmon/schedule';
import { SALMON_WEAPONS } from '@/domain/salmon/weapons';
import { MAX_SPEECH_LENGTH, normalizeSpeechText } from '@/domain/speech/voice';

import {
  fillFortuneMessage,
  FORTUNE_MESSAGE_MAX_LENGTH,
  fortuneDisplayName,
  FORTUNES,
  fortuneSpeechText,
  fortuneWeaponNames,
  parseFortuneSettings,
  pickFortune,
} from './fortune';
import { FORTUNE_MESSAGES } from './messages';

const length = (text: string) => Array.from(text).length;
const longest = (names: string[]) => names.reduce((a, b) => (length(b) > length(a) ? b : a));
const LONGEST_BOSS = longest(SALMON_BOSSES.map((b) => b.name));
const LONGEST_WEAPON = longest(SALMON_WEAPONS.map((w) => w.name));
const fillLongest = (template: string) => template.replace('{boss}', LONGEST_BOSS).replace('{weapon}', LONGEST_WEAPON);

describe('FORTUNES', () => {
  it('is ordered from the best to the worst', () => {
    expect(FORTUNES.map((f) => f.label)).toEqual(['大吉', '吉', '中吉', '小吉', '末吉', '凶', '大凶']);
  });

  it('has weights that add up to 100, with chukichi the most likely', () => {
    expect(FORTUNES.reduce((sum, f) => sum + f.weight, 0)).toBe(100);
    expect(FORTUNES.toSorted((a, b) => b.weight - a.weight)[0].id).toBe('chukichi');
    expect(FORTUNES.toSorted((a, b) => a.weight - b.weight)[0].id).toBe('daikyo');
  });
});

describe('FORTUNE_MESSAGES', () => {
  it.each(FORTUNES.map((f) => [f.label, f.id] as const))('has 20 one-line messages short enough to read aloud for %s', (_, id) => {
    const messages = FORTUNE_MESSAGES[id];
    expect(messages).toHaveLength(20);
    for (const message of messages) {
      const filled = fillLongest(message);
      expect(filled, message).not.toMatch(/[{}\n]/);
      expect(filled, message).not.toMatch(/。$/);
      expect(length(filled), message).toBeLessThanOrEqual(FORTUNE_MESSAGE_MAX_LENGTH);
      // いちばん長い名前でも、読み上げの上限で文が切れない
      const speech = fortuneSpeechText({ userName: 'あいうえお'.repeat(5), fortune: id, message: filled });
      expect(normalizeSpeechText(speech), message).toBe(speech);
      expect(speech.length, message).toBeLessThanOrEqual(MAX_SPEECH_LENGTH);
    }
  });

  it('does not repeat a message', () => {
    const all = Object.values(FORTUNE_MESSAGES).flat();
    expect(new Set(all).size).toBe(all.length);
  });
});

describe('pickFortune', () => {
  it('follows the weights', () => {
    expect(pickFortune(() => 0)).toBe('daikichi');
    expect(pickFortune(() => 0.0999)).toBe('daikichi');
    expect(pickFortune(() => 0.1)).toBe('kichi');
    expect(pickFortune(() => 0.2699)).toBe('kichi');
    expect(pickFortune(() => 0.27)).toBe('chukichi');
    expect(pickFortune(() => 0.5699)).toBe('chukichi');
    expect(pickFortune(() => 0.97)).toBe('daikyo');
    expect(pickFortune(() => 0.9999)).toBe('daikyo');
  });
});

describe('fillFortuneMessage', () => {
  it('replaces the boss and the weapon', () => {
    expect(fillFortuneMessage('{weapon}と{boss}', () => 0)).toBe(`${SALMON_WEAPONS[0].name}と${SALMON_BOSSES[0].name}`);
    expect(fillFortuneMessage('{boss}', () => 0.9999)).toBe(SALMON_BOSSES.at(-1)?.name);
    expect(fillFortuneMessage('テッパンに轢かれてデスするでしょう')).toBe('テッパンに轢かれてデスするでしょう');
  });

  it('does not pick a boss that the message already mentions', () => {
    const others = SALMON_BOSSES.filter((b) => b.name !== 'テッキュウ');
    const filled = others.map((_, i) => fillFortuneMessage('テッキュウの弾と{boss}', () => i / others.length));
    expect(filled).toEqual(others.map((b) => `テッキュウの弾と${b.name}`));
  });

  it('picks the weapon from the given names', () => {
    expect([0, 0.5].map((r) => fillFortuneMessage('{weapon}', () => r, ['わかばシューター', 'リッター4K']))).toEqual(['わかばシューター', 'リッター4K']);
  });
});

describe('fortuneWeaponNames', () => {
  const shift = (...names: string[]): SalmonScheduleEntry =>
    ({ kind: 'regular', startTime: 0, endTime: 1, stage: { name: '', image: '' }, weapons: names.map((name) => ({ name, image: '' })) });

  it('returns the weapons supplied in the shift, leaving out the random ones', () => {
    expect(fortuneWeaponNames(shift('わかばシューター', 'リッター4K', 'ランダム', 'ランダム'))).toEqual(['わかばシューター', 'リッター4K']);
    expect(fortuneWeaponNames(shift('クマサン印のブラスター'))).toEqual(['クマサン印のブラスター']);
  });

  it('falls back to all weapons but the grizzco ones when the shift is random or unknown', () => {
    const common = SALMON_WEAPONS.filter((w) => w.category !== 'クマサン印').map((w) => w.name);
    expect(fortuneWeaponNames(shift('ランダム', 'ランダム', 'ランダム', 'ランダム'))).toEqual(common);
    expect(fortuneWeaponNames(null)).toEqual(common);
  });
});

describe('fortuneSpeechText', () => {
  it('reads the fortune in kana and WAVE as a word', () => {
    expect(fortuneSpeechText({ userName: 'エディ', fortune: 'kichi', message: '満潮WAVEで金イクラ大量獲得の予感がします' }))
      .toBe('エディさんの今日の運勢は、きちです。満潮ウェーブで金イクラ大量獲得の予感がします');
    expect(fortuneSpeechText({ userName: 'エディ', fortune: 'suekichi', message: 'EX-WAVEあたりで花が開くでしょう' }))
      .toContain('すえきちです。エクストラウェーブあたり');
  });

  it('shortens repeated characters and long names', () => {
    expect(fortuneSpeechText({ userName: 'ああああああ', fortune: 'kyo', message: '' })).toBe('ああさんの今日の運勢は、きょうです。');
    expect(fortuneSpeechText({ userName: 'いろはにほ'.repeat(5), fortune: 'kyo', message: '' })).toMatch(/^(いろはにほ){4}さんの/);
  });
});

describe('fortuneDisplayName', () => {
  it('cleans the name, and falls back when nothing is left', () => {
    expect(fortuneDisplayName(' エディ\u202E\n ')).toBe('エディ');
    expect(fortuneDisplayName('\u200B')).toBe('ゲスト');
  });
});

describe('parseFortuneSettings', () => {
  it('accepts valid settings only', () => {
    expect(parseFortuneSettings({ enabled: false, soundVolume: 0, extra: 1 })).toEqual({ enabled: false, soundVolume: 0 });
    for (const value of [null, {}, { enabled: 'on', soundVolume: 0.5 }, { enabled: true, soundVolume: 1.1 }, { enabled: true, soundVolume: Number.NaN }]) {
      expect(parseFortuneSettings(value)).toBeNull();
    }
  });
});
