import { describe, expect, it } from 'vitest';

import { getFollowerProgress, getTikTokFollowerProgress } from './progress';

describe('getFollowerProgress', () => {
  const twitch = { followerTotal: 10, goal: null };

  it('prefers the Twitch follower goal', () => {
    expect(getFollowerProgress({ ...twitch, goal: { current: 12, target: 30 } }, 20)).toEqual({ current: 12, target: 30 });
  });

  it('falls back to the follower total and the manual goal', () => {
    expect(getFollowerProgress(twitch, 20)).toEqual({ current: 10, target: 20 });
  });

  it('returns null without any goal', () => {
    expect(getFollowerProgress(twitch, null)).toBeNull();
  });

  it('returns null before the Twitch script sends the follower total', () => {
    expect(getFollowerProgress({ followerTotal: null, goal: null }, 20)).toBeNull();
  });
});

describe('getTikTokFollowerProgress', () => {
  it('uses the manual goal, even after it is reached', () => {
    expect(getTikTokFollowerProgress(193, 250)).toEqual({ current: 193, target: 250 });
    expect(getTikTokFollowerProgress(260, 250)).toEqual({ current: 260, target: 250 });
  });

  it.each([[0, 100], [193, 200], [199, 200], [200, 300], [201, 300]])('aims for the next hundred without a manual goal (%i -> %i)', (total, target) => {
    expect(getTikTokFollowerProgress(total, null)).toEqual({ current: total, target });
  });

  it('returns null before the TikTok script sends the follower total', () => {
    expect(getTikTokFollowerProgress(null, 250)).toBeNull();
    expect(getTikTokFollowerProgress(null, null)).toBeNull();
  });
});
