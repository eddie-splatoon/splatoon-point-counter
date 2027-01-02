import { describe, expect, it } from 'vitest';

import { MAX_COUNT, MAX_STAGE_LENGTH, parseJob } from './job';

describe('parseJob', () => {
  const body = { goldenEggs: 30, bossKills: 12, deaths: 1, cleared: false, waveReached: 2, stage: '  シェケナダム ' };

  it('accepts a failed job and trims the stage', () => {
    expect(parseJob(body)).toEqual({ ...body, stage: 'シェケナダム', weapons: [], jobKind: null });
  });

  it('defaults waveReached to the last wave when cleared', () => {
    expect(parseJob({ goldenEggs: 0, bossKills: 0, deaths: 0, cleared: true })).toEqual({
      goldenEggs: 0, bossKills: 0, deaths: 0, cleared: true, waveReached: 3, stage: '', weapons: [], jobKind: null,
    });
  });

  it('allows five waves and five weapons in a team contest', () => {
    const weapons = ['bold', 'bold', 'bold', 'bold', 'bold'];
    expect(parseJob({ goldenEggs: 0, bossKills: 0, deaths: 0, cleared: true, weapons, jobKind: 'teamContest' }))
      .toMatchObject({ waveReached: 5, weapons, jobKind: 'teamContest' });
    expect(parseJob({ ...body, waveReached: 4, jobKind: 'teamContest' })).toMatchObject({ waveReached: 4, cleared: false });
  });

  it('keeps three waves for a big run', () => {
    expect(parseJob({ ...body, cleared: true, waveReached: undefined, jobKind: 'bigRun' })).toMatchObject({ waveReached: 3, jobKind: 'bigRun' });
  });

  it('accepts up to four weapons including the same weapon twice', () => {
    const weapons = ['sshooter', 'sshooter', 'kuma_roller', 'pablo'];
    expect(parseJob({ ...body, weapons })).toMatchObject({ weapons });
  });

  it('accepts the maximum count', () => {
    expect(parseJob({ ...body, goldenEggs: MAX_COUNT })).toMatchObject({ goldenEggs: MAX_COUNT });
  });

  it('truncates a long stage name', () => {
    const parsed = parseJob({ ...body, stage: 'あ'.repeat(MAX_STAGE_LENGTH + 10) });
    expect(typeof parsed !== 'string' && parsed.stage).toHaveLength(MAX_STAGE_LENGTH);
  });

  it.each([
    ['null body', null],
    ['missing goldenEggs', { ...body, goldenEggs: undefined }],
    ['negative bossKills', { ...body, bossKills: -1 }],
    ['fractional deaths', { ...body, deaths: 0.5 }],
    ['too many golden eggs', { ...body, goldenEggs: MAX_COUNT + 1 }],
    ['string goldenEggs', { ...body, goldenEggs: '30' }],
    ['missing cleared', { ...body, cleared: undefined }],
    ['missing waveReached on failure', { ...body, waveReached: undefined }],
    ['waveReached 0', { ...body, waveReached: 0 }],
    ['waveReached 4', { ...body, waveReached: 4 }],
    ['cleared before the last wave', { ...body, cleared: true, waveReached: 2 }],
    ['non-string stage', { ...body, stage: 1 }],
    ['non-array weapons', { ...body, weapons: 'sshooter' }],
    ['an unknown weapon', { ...body, weapons: ['sshooter', 'splatscope'] }],
    ['six weapons', { ...body, weapons: ['bold', 'bold', 'bold', 'bold', 'bold', 'bold'] }],
    ['an unknown jobKind', { ...body, jobKind: 'privateJob' }],
    ['a team contest cleared before WAVE 5', { ...body, cleared: true, waveReached: 3, jobKind: 'teamContest' }],
    ['waveReached 6 in a team contest', { ...body, waveReached: 6, jobKind: 'teamContest' }],
  ])('rejects %s', (_, input) => {
    expect(typeof parseJob(input)).toBe('string');
  });
});
