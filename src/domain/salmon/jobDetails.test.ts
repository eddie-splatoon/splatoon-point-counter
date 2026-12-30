import { describe, expect, it } from 'vitest';

import { parseJobDetails } from './jobDetails';

describe('parseJobDetails', () => {
  it('accepts details with unread items left out', () => {
    expect(parseJobDetails({})).toMatchObject({ hazardLevel: null, waves: [], players: [], bosses: [] });
  });

  it('normalizes names and drops control characters', () => {
    const parsed = parseJobDetails({ players: [{ position: 1, name: ' ＡＢ\u0007Ｃ ' }] });
    expect(parsed).toMatchObject({ players: [{ name: 'ABC' }] });
  });

  it.each([
    [[], /details/],
    [{ hazardLevel: 1000 }, /hazardLevel/],
    [{ jobRate: 'x' }, /jobRate/],
    [{ kingDefeated: 'yes' }, /kingDefeated/],
    [{ teamGoldenEggs: -1 }, /counts/],
    [{ waves: [{ wave: 7 }] }, /wave/],
    [{ waves: [{ wave: 1 }, { wave: 1 }] }, /duplicates/],
    [{ waves: [{ wave: 1, waterLevel: '大潮' }] }, /waterLevel/],
    [{ players: [{ position: 4 }] }, /position/],
    [{ players: [{ position: 0, weapons: ['unknown'] }] }, /weapons/],
    [{ players: [{ position: 0, special: 'unknown' }] }, /special/],
    [{ bosses: [{ boss: 'unknown', appearances: 1, teamKills: 1, selfKills: 1 }] }, /boss/],
    [{ bosses: [{ boss: 'hebi', appearances: 1, teamKills: 2, selfKills: 1 }] }, /selfKills <= teamKills <= appearances/],
  ])('rejects invalid details %j', (body, message) => {
    expect(parseJobDetails(body)).toMatch(message);
  });
});
