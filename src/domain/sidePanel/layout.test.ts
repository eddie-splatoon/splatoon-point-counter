import { describe, expect, it } from 'vitest';

import { exceedsSlotArea, pickRotationSlot, verticalSlotArea, verticalSlotScale } from './layout';
import { getDefaultSidePanelSettings, SidePanelSettings } from './settings';

describe('pickRotationSlot', () => {
  it('cycles through the rotation slots', () => {
    const settings: SidePanelSettings = { ...getDefaultSidePanelSettings(), rotationSlots: ['salmon', 'challenges', 'burndown'] };
    expect([0, 1, 2, 3].map((i) => pickRotationSlot(settings, i))).toEqual(['salmon', 'challenges', 'burndown', 'salmon']);
  });

  it('skips the slots with nothing to show', () => {
    const settings: SidePanelSettings = { ...getDefaultSidePanelSettings(), rotationSlots: ['salmon', 'weaponCard', 'challenges'] };
    const canShow = (slot: string) => slot !== 'challenges';
    expect([0, 1, 2, 3].map((i) => pickRotationSlot(settings, i, canShow))).toEqual(['salmon', 'weaponCard', 'salmon', 'weaponCard']);
    expect(pickRotationSlot(settings, 0, () => false)).toBeNull();
  });

  it('returns null without rotation slots', () => {
    expect(pickRotationSlot({ ...getDefaultSidePanelSettings(), rotationSlots: [] }, 3)).toBeNull();
  });

  it('shows the stats fixed and rotates nothing by default', () => {
    expect(getDefaultSidePanelSettings()).toMatchObject({ fixedSlots: ['salmon'], rotationSlots: [] });
  });
});

describe('exceedsSlotArea', () => {
  const settings = (fixedSlots: SidePanelSettings['fixedSlots'], rotationSlots: SidePanelSettings['rotationSlots'], challengeCount = 0) => ({
    fixedSlots,
    rotationSlots,
    challenges: Array.from({ length: challengeCount }, (_, i) => ({ id: i + 1, text: 'お題', done: false })),
  });

  it.each([
    ['the stats alone', settings(['salmon'], [])],
    ['the schedule with the stats rotating below', settings(['schedule'], ['salmon', 'challenges'], 3)],
    ['the burndown rotating alone', settings([], ['burndown'])],
    ['the schedule with the stats and the weapon card rotating below', settings(['schedule'], ['salmon', 'weaponCard'])],
    ['the schedule with the stats and the boss ranking rotating below', settings(['schedule'], ['salmon', 'bossRanking'])],
  ])('fits %s', (_, s) => {
    expect(exceedsSlotArea(s)).toBe(false);
  });

  it.each([
    ['three fixed slots', settings(['schedule', 'salmon', 'challenges'], [], 4)],
    ['the burndown rotating below two fixed slots', settings(['schedule', 'salmon'], ['burndown'])],
    ['many challenges rotating below the schedule', settings(['schedule'], ['challenges'], 8)],
    ['the weapon card below the schedule and the stats', settings(['schedule', 'salmon', 'weaponCard'], [])],
    ['the boss ranking below the schedule and the stats', settings(['schedule', 'salmon', 'bossRanking'], [])],
  ])('does not fit %s', (_, s) => {
    expect(exceedsSlotArea(s)).toBe(true);
  });

  it('ignores challenges with nothing to show', () => {
    expect(exceedsSlotArea(settings(['schedule', 'salmon', 'challenges'], [], 0))).toBe(false);
  });
});

describe('verticalSlotScale', () => {
  const settings = (fixedSlots: SidePanelSettings['fixedSlots'], rotationSlots: SidePanelSettings['rotationSlots'], challengeCount = 0) => ({
    fixedSlots,
    rotationSlots,
    challenges: Array.from({ length: challengeCount }, (_, i) => ({ id: i + 1, text: 'お題', done: false })),
  });
  // 拡大後のスロットが領域に収まるか（幅は 250px のカードと 12px の間隔、高さは目安の最大）
  const fits = (scale: number, columns: number, height: number) => {
    const area = verticalSlotArea();
    return (250 * columns + 12 * (columns - 1)) * scale <= area.width && height * scale <= area.height;
  };

  it('enlarges a few slots up to the limit', () => {
    expect(verticalSlotScale(settings(['salmon'], []))).toBe(1.5);
  });

  it('shrinks to fit many slots side by side', () => {
    const scale = verticalSlotScale(settings(['schedule', 'salmon', 'bossRanking'], ['weaponCard']));
    expect(scale).toBeLessThan(1);
    expect(fits(scale, 4, 222)).toBe(true);
  });

  it('shrinks to fit the height of many challenges', () => {
    const scale = verticalSlotScale(settings([], ['salmon', 'challenges'], 8));
    expect(scale).toBeLessThan(1);
    expect(fits(scale, 1, 450)).toBe(true);
  });

  it('does not count challenges with nothing to show as a column', () => {
    expect(verticalSlotScale(settings(['schedule', 'salmon', 'challenges'], [], 0)))
      .toBe(verticalSlotScale(settings(['schedule', 'salmon'], [])));
  });

  it('does not count slots that cannot be shown yet', () => {
    // スケジュールが未取得なら 2 列、ローテーション枠のバーンダウンも高さに数えない
    const canShow = (slot: string) => slot !== 'schedule' && slot !== 'burndown';
    expect(verticalSlotScale(settings(['schedule', 'salmon', 'weaponCard'], ['burndown']), canShow))
      .toBe(verticalSlotScale(settings(['salmon', 'weaponCard'], [])));
  });
});
