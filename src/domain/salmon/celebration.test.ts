import { describe, expect, it } from 'vitest';

import { formatCelebration } from './celebration';

describe('formatCelebration', () => {
  it.each([
    [{ kind: 'selfGoldenEggs' as const, value: 38 }, '本日の最高納品数を更新しました！38個', '金イクラ 38個'],
    [{ kind: 'selfBossKills' as const, value: 27 }, '本日の最高討伐数を更新しました！27体', 'オオモノ 27体'],
    [{ kind: 'teamGoldenEggs' as const, value: 152 }, '本日のハイスコアを更新しました！152個', 'ハイスコア 152個'],
  ])('uses the sentence for a single record %j', (achievement, message, detail) => {
    expect(formatCelebration([achievement])).toEqual({ telop: `🎉 本日の最高記録を更新！\n${detail}`, message });
  });

  it('uses the sentence for defeating every boss alone', () => {
    expect(formatCelebration([{ kind: 'allBosses', value: null }])).toEqual({ telop: '🎉 オオモノ全処理！', message: '先程のバイトは全てのオオモノを処理しました！' });
  });

  it('merges several achievements into one message', () => {
    expect(formatCelebration([
      { kind: 'selfGoldenEggs', value: 38 },
      { kind: 'selfBossKills', value: 27 },
      { kind: 'teamGoldenEggs', value: 152 },
      { kind: 'allBosses', value: null },
    ])).toEqual({
      telop: '🎉 本日の最高記録を更新！\n金イクラ 38個 / オオモノ 27体 / ハイスコア 152個 / 全処理',
      message: '本日の最高納品数38個、最高討伐数27体、ハイスコア152個を更新しました！さらに全てのオオモノを処理しました！',
    });
    expect(formatCelebration([{ kind: 'selfBossKills', value: 27 }, { kind: 'allBosses', value: null }])?.message)
      .toBe('本日の最高討伐数27体を更新しました！さらに全てのオオモノを処理しました！');
  });

  it('returns null when there is nothing to celebrate', () => {
    expect(formatCelebration([])).toBeNull();
  });
});
