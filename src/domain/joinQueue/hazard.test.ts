import { describe, expect, it } from 'vitest';

import { estimateRoomHazard, isStaleRating, ratingAxis, ratingOfHazard, recommendHazards, roundHazard } from './hazard';
import { formatHazardWithRating } from './messages';
import { JoinRating } from './rating';

const r = (tier: number, points: number | null): JoinRating => ({ tier, points, note: null });
const person = (rating: JoinRating | null, ratedAt: number | null = null) => ({ rating, ratedAt });

describe('ratingAxis', () => {
  it('adds tier*100 below でんせつ and 800 for でんせつ, approximating a missing point', () => {
    expect(ratingAxis(r(0, 0))).toBe(0);
    expect(ratingAxis(r(4, 40))).toBe(440);
    expect(ratingAxis(r(7, 99))).toBe(799);
    expect(ratingAxis(r(8, 999))).toBe(1799);
    expect(ratingAxis(r(4, null))).toBe(450);
    expect(ratingAxis(r(8, null))).toBe(1200);
  });
});

describe('roundHazard', () => {
  it('rounds to the step and keeps MAX at 333%', () => {
    expect(roundHazard(164, 10)).toBe(160);
    expect(roundHazard(166, 5)).toBe(165);
    expect(roundHazard(332, 5)).toBe(330);
    expect(roundHazard(332.6, 5)).toBe(333);
    expect(roundHazard(333, 10)).toBe(333);
  });
});

describe('ratingOfHazard / formatHazardWithRating', () => {
  it('turns a hazard level back into the equivalent grade', () => {
    expect(formatHazardWithRating(230)).toBe('230%（でんせつ 350 相当）');
    expect(formatHazardWithRating(333)).toBe('333%（でんせつ 865 相当）');
    expect(formatHazardWithRating(160)).toBe('160%（でんせつ 0 相当）');
    expect(formatHazardWithRating(88)).toBe('88%（たつじん 40 相当）');
    expect(formatHazardWithRating(155)).toBe('155%（たつじん+3 75 相当）');
    expect(ratingOfHazard(0)).toEqual({ tier: 0, points: 0, note: null });
  });

  it('round-trips with ratingAxis', () => {
    for (const axis of [0, 99, 440, 799, 800, 1150, 1665]) {
      expect(ratingAxis(ratingOfHazard(axis / 5))).toBe(axis);
    }
  });
});

describe('estimateRoomHazard', () => {
  it('reaches 333% when everyone is でんせつ 865 or more', () => {
    const room = estimateRoomHazard(person(r(8, 865)), [person(r(8, 900)), person(r(8, 999)), person(r(8, 865))], null);
    expect(room).toMatchObject({ estimate: 333, counted: 4, unknown: 0, wild: 0 });
  });

  it('averages the axes and divides by 5', () => {
    // (1620 + 440) / 2 = 1030 → 206%
    const room = estimateRoomHazard(person(r(8, 820)), [person(r(4, 40))], null);
    expect(room.estimate).toBe(206);
    expect(room.lowest).toBe(88);
  });

  it('leaves out people whose rating is unknown and counts the missing members as wild', () => {
    const room = estimateRoomHazard(person(r(8, 500)), [person(null)], null);
    expect(room).toMatchObject({ estimate: 260, counted: 1, unknown: 1, wild: 2 });
  });

  it('uses only the first three participants with the streamer', () => {
    const room = estimateRoomHazard(person(r(8, 500)), [person(r(8, 500)), person(r(8, 500)), person(r(8, 500)), person(r(0, 0))], null);
    expect(room).toMatchObject({ estimate: 260, counted: 4, wild: 0 });
  });

  it('cannot estimate without any known rating, including the streamer', () => {
    expect(estimateRoomHazard(null, [person(null)], null)).toMatchObject({ estimate: null, counted: 0, unknown: 2, wild: 2, lowest: null });
  });

  it('counts ratings from before the shift began as stale', () => {
    const room = estimateRoomHazard(person(r(8, 500), 50), [person(r(8, 500), 150), person(r(8, 500), null)], 100);
    expect(room.stale).toBe(1);
    expect(estimateRoomHazard(person(r(8, 500), 50), [], null).stale).toBe(0);
  });

  it('counts participants with a lower title than the streamer', () => {
    const room = estimateRoomHazard(person(r(8, 0)), [person(r(7, 99)), person(r(8, 999)), person(null)], null);
    expect(room.lowerTier).toBe(1);
    expect(estimateRoomHazard(null, [person(r(0, 0))], null).lowerTier).toBe(0);
  });
});

describe('isStaleRating', () => {
  it('is stale only when both times are known and the rating is older than the shift', () => {
    expect(isStaleRating(50, 100)).toBe(true);
    expect(isStaleRating(100, 100)).toBe(false);
    expect(isStaleRating(null, 100)).toBe(false);
    expect(isStaleRating(50, null)).toBe(false);
  });
});

describe('recommendHazards', () => {
  it('recommends the lowest person for practice, the estimate for normal and 333% for a challenge, every 5%', () => {
    const room = estimateRoomHazard(person(r(8, 820)), [person(r(4, 40))], null);
    expect(recommendHazards(room)).toEqual({ practice: 90, normal: 205, challenge: 333 });
    expect(recommendHazards(estimateRoomHazard(null, [], null))).toBeNull();
  });
});
