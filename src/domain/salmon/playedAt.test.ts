import { describe, expect, it } from 'vitest';

import { parsePlayedAt } from './playedAt';

describe('parsePlayedAt', () => {
  it('reads the date shown in the app as Japan time', () => {
    expect(parsePlayedAt('2026/6/21 15:47')).toBe(Date.parse('2026-06-21T06:47:00Z'));
    expect(parsePlayedAt('2026/11/09 09:05')).toBe(Date.parse('2026-11-09T00:05:00Z'));
  });

  it('returns null for an unexpected format', () => {
    expect(parsePlayedAt('6/21 15:47')).toBeNull();
  });
});
