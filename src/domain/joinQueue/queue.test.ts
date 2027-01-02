import { describe, expect, it } from 'vitest';

import { JOIN_STATS_DAYS, parseStoredJoinStats, recentJoinStats } from './queue';

const DAY = 24 * 60 * 60_000;
const stats = (closedAt: number) => ({ openedAt: closedAt - 1000, closedAt, joined: 3, called: 2, repeated: 1 });

describe('parseStoredJoinStats', () => {
  it('drops broken entries and treats anything but a list as empty', () => {
    expect(parseStoredJoinStats(null)).toEqual([]);
    expect(parseStoredJoinStats({ openedAt: 1 })).toEqual([]);
    expect(parseStoredJoinStats([stats(5000), null, 'x', { ...stats(5000), joined: '3' }])).toEqual([stats(5000)]);
  });
});

describe('recentJoinStats', () => {
  it('keeps the windows closed within the period', () => {
    const now = 100 * DAY;
    const edge = stats(now - JOIN_STATS_DAYS * DAY);
    expect(recentJoinStats([stats(now - JOIN_STATS_DAYS * DAY - 1), edge, stats(now)], now)).toEqual([edge, stats(now)]);
  });
});
