import { describe, expect, it } from 'vitest';

import { MAX_IMPORT_JOBS } from './importRequest';
import { SalmonImportResult, parseImportResult } from './importResult';

const job = (goldenEggs = 85) => ({ goldenEggs, bossKills: 12, deaths: 2, cleared: true, waveReached: 3, stage: 'シェケナダム', weapons: [], jobKind: null });
const succeeded = (...playedAts: string[]): SalmonImportResult => ({
  status: 'succeeded',
  jobs: playedAts.map((playedAt, i) => ({ job: job(80 + i), playedAt, details: null })),
  captures: ['20261110-210600-detail.png'],
});

describe('parseImportResult', () => {
  it('accepts valid bodies', () => {
    expect(parseImportResult({ id: 1, status: 'processing' })).toEqual({ id: 1, result: { status: 'processing' } });
    expect(parseImportResult({ id: 1, status: 'succeeded', jobs: [{ job: job(80), playedAt: ' 2026/11/10 21:05 ' }], captures: ['20261110-210600-detail.png'] }))
      .toEqual({ id: 1, result: succeeded('2026/11/10 21:05') });
    expect(parseImportResult({ id: 1, status: 'failed', error: ' x ' })).toEqual({ id: 1, result: { status: 'failed', error: 'x', captures: [] } });
  });

  it('rejects invalid bodies', () => {
    const valid = { job: job(), playedAt: '2026/11/10 21:05' };
    expect(parseImportResult({ id: 0, status: 'processing' })).toMatch(/id/);
    expect(parseImportResult({ id: 1, status: 'done' })).toMatch(/status/);
    expect(parseImportResult({ id: 1, status: 'succeeded', jobs: [] })).toMatch(/jobs/);
    expect(parseImportResult({ id: 1, status: 'succeeded', jobs: Array(MAX_IMPORT_JOBS + 1).fill(valid) })).toMatch(/jobs/);
    expect(parseImportResult({ id: 1, status: 'succeeded', jobs: [{ ...valid, job: { ...job(), goldenEggs: -1 } }] })).toMatch(/goldenEggs/);
    expect(parseImportResult({ id: 1, status: 'succeeded', jobs: [{ ...valid, playedAt: '' }] })).toMatch(/playedAt/);
    expect(parseImportResult({ id: 1, status: 'succeeded', jobs: [valid], captures: ['../overlay.db'] })).toMatch(/captures/);
    expect(parseImportResult({ id: 1, status: 'succeeded', jobs: [valid], captures: ['x.jpg'] })).toMatch(/captures/);
    expect(parseImportResult({ id: 1, status: 'failed', error: ' ' })).toMatch(/error/);
  });

  it('keeps the job and drops only the details when the details are invalid', () => {
    const valid = { job: job(), playedAt: '2026/11/10 21:05' };
    for (const details of [
      { hazardLevel: -1 },
      { bosses: [{ boss: 'unknown', appearances: 1, teamKills: 1, selfKills: 0 }] },
      { bosses: [{ boss: 'hebi', appearances: 2, teamKills: 3, selfKills: 0 }] },
    ]) {
      expect(parseImportResult({ id: 1, status: 'succeeded', jobs: [{ ...valid, details }] }))
        .toMatchObject({ result: { jobs: [{ job: valid.job, details: null }] } });
    }
  });

  it('accepts jobs with details', () => {
    const parsed = parseImportResult({
      id: 1, status: 'succeeded',
      jobs: [{ job: job(), playedAt: '2026/11/10 21:05', details: { hazardLevel: 333, bosses: [{ boss: 'hebi', appearances: 5, teamKills: 5, selfKills: 2 }] } }],
    });
    expect(parsed).toMatchObject({ result: { jobs: [{ details: { hazardLevel: 333, bosses: [{ boss: 'hebi', selfKills: 2 }] } }] } });
  });
});
