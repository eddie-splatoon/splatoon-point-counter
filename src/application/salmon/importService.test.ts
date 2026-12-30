// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest';

import { salmonImportService, salmonRecordService } from '@/composition/container';
import { resetForTest } from '@/composition/testing';
import {
  SALMON_IMPORT_EXPIRED_ERROR,
  SALMON_IMPORT_PROCESSING_TTL_MS,
  SALMON_IMPORT_REQUEST_TTL_MS,
  SALMON_IMPORT_TIMED_OUT_ERROR,
} from '@/domain/salmon/importRequest';
import { SalmonImportResult, parseImportResult } from '@/domain/salmon/importResult';

const { request: requestImport, listPending: listPendingImports, list: listImports, getRecordedJobs } = salmonImportService;

const updateImport = async (id: number, result: SalmonImportResult, now: number) => {
  const reported = await salmonImportService.report(id, result, now);
  return typeof reported === 'string' ? reported : reported.import;
};

const job = (goldenEggs = 85) => ({ goldenEggs, bossKills: 12, deaths: 2, cleared: true, waveReached: 3, stage: 'シェケナダム', weapons: [], jobKind: null });
const succeeded = (...playedAts: string[]): SalmonImportResult => ({
  status: 'succeeded',
  jobs: playedAts.map((playedAt, i) => ({ job: job(80 + i), playedAt, details: null })),
  captures: ['20261110-210600-detail.png'],
});

/** 依頼して取り込み中にする */
const startImport = async (now = 1000) => {
  const { id } = requestImport(now);
  await updateImport(id, { status: 'processing' }, now);
  return id;
};

beforeEach(() => {
  resetForTest();
});

describe('salmon result imports', () => {
  it('requests an import and returns the active one instead of creating another', async () => {
    const first = requestImport(1000);
    expect(first).toMatchObject({ status: 'pending', requestedAt: 1000, jobId: null, recordedCount: 0, captures: [] });
    expect(listPendingImports(1000)).toEqual([first]);
    expect(requestImport(2000)).toEqual(first);

    await updateImport(first.id, { status: 'processing' }, 2000);
    expect(requestImport(3000).id).toBe(first.id);
    expect(listPendingImports(3000)).toEqual([]);
  });

  it('expires requests that were not picked up and imports that stopped while processing', async () => {
    const first = requestImport(1000);
    const later = 1000 + SALMON_IMPORT_REQUEST_TTL_MS + 1;
    expect(listImports(20, later)[0]).toMatchObject({ id: first.id, status: 'failed', error: SALMON_IMPORT_EXPIRED_ERROR });
    expect(await updateImport(first.id, { status: 'processing' }, later)).toBe('notFound');

    const second = await startImport(later);
    const stopped = later + SALMON_IMPORT_PROCESSING_TTL_MS + 1;
    expect(listImports(20, stopped)[0]).toMatchObject({ id: second, status: 'failed', error: SALMON_IMPORT_TIMED_OUT_ERROR });
  });

  it('records the job when the import succeeds', async () => {
    const { id } = requestImport(1000);
    expect(await updateImport(id, succeeded('2026/11/10 21:05'), 1500)).toBe('notFound'); // 開始前は結果を書き込めない
    await updateImport(id, { status: 'processing' }, 1500);
    const result = await updateImport(id, succeeded('2026/11/10 21:05'), 2000);
    const summary = salmonRecordService.getSummary();
    expect(summary.jobs).toHaveLength(1);
    expect(summary.lastJob).toMatchObject(job(80));
    expect(result).toMatchObject({
      status: 'succeeded', jobId: summary.lastJob!.id, playedAt: '2026/11/10 21:05', recordedCount: 1, captures: ['20261110-210600-detail.png'], completedAt: 2000,
    });

    // 結果は 1 回だけ
    expect(await updateImport(id, succeeded('2026/11/10 21:15'), 3000)).toBe('notFound');
  });

  it('records missed jobs oldest first and skips the ones already recorded', async () => {
    await updateImport(await startImport(), succeeded('2026/11/10 20:50'), 1000);

    const id = await startImport(2000);
    const result = await updateImport(id, succeeded('2026/11/10 20:50', '2026/11/10 20:58', '2026/11/10 21:05'), 2000);
    expect(result).toMatchObject({ status: 'succeeded', playedAt: '2026/11/10 21:05', recordedCount: 2 });
    // 「前回」が最新のバイトになるよう、古い順に記録する
    expect(salmonRecordService.getSummary().jobs.map((j) => j.goldenEggs)).toEqual([82, 81, 80]);
    expect(getRecordedJobs().playedAt).toEqual(['2026/11/10 21:05', '2026/11/10 20:58', '2026/11/10 20:50']);
  });

  it('does not record the same job twice unless the earlier record was deleted', async () => {
    await updateImport(await startImport(), succeeded('2026/11/10 21:05'), 1000);

    const second = await startImport(2000);
    expect(await updateImport(second, succeeded('2026/11/10 21:05'), 2000)).toBe('duplicate');
    expect(listImports(20, 2000)[0]).toMatchObject({ id: second, status: 'processing' });
    expect(salmonRecordService.getSummary().jobs).toHaveLength(1);

    // 読み間違いで記録を消したら、同じバイトを取り込み直せる
    salmonRecordService.deleteJob(salmonRecordService.getSummary().lastJob!.id);
    expect(await updateImport(second, succeeded('2026/11/10 21:05'), 2500)).toMatchObject({ status: 'succeeded' });
    expect(salmonRecordService.getSummary().jobs).toHaveLength(1);
  });

  it('does not record a corrected job again when going back for missed jobs', async () => {
    await updateImport(await startImport(), succeeded('2026/11/10 20:58'), 1000);
    // 読み間違い（3142）を修正で直す。削除→手入力だと日時が消えて、次の取り込みで遡ったときに二重に記録される
    salmonRecordService.updateJob(salmonRecordService.getSummary().lastJob!.id, job(31));

    const id = await startImport(2000);
    expect(await updateImport(id, succeeded('2026/11/10 20:58', '2026/11/10 21:05'), 2000)).toMatchObject({ recordedCount: 1 });
    expect(salmonRecordService.getSummary().jobs.map((j) => j.goldenEggs)).toEqual([81, 31]);
  });

  it('records failures with the captures', async () => {
    const id = await startImport();
    expect(await updateImport(id, { status: 'failed', error: 'ミラーリングが見つかりません', captures: ['a.png'] }, 2000))
      .toMatchObject({ status: 'failed', error: 'ミラーリングが見つかりません', captures: ['a.png'], completedAt: 2000 });
    expect(salmonRecordService.getSummary().jobs).toHaveLength(0);
  });

  it('returns the start of the current session for the script', async () => {
    expect(getRecordedJobs()).toEqual({ playedAt: [], sessionStartedAt: null });
    salmonRecordService.startSession('', 5000);
    expect(getRecordedJobs().sessionStartedAt).toBe(5000);
  });
});

describe('importing details', () => {
  it('records the details with the job and ranks the bosses', async () => {
    const id = await startImport();
    const details = parseImportResult({
      id, status: 'succeeded',
      jobs: [{ job: job(), playedAt: '2026/11/10 21:05', details: { bosses: [{ boss: 'tower', appearances: 6, teamKills: 6, selfKills: 3 }] } }],
    });
    if (typeof details === 'string') throw new Error(details);
    await updateImport(id, details.result, 2000);
    expect(salmonRecordService.getSummary().bossRanking.lastJob).toEqual([{ boss: 'tower', appearances: 6, teamKills: 6, selfKills: 3 }]);
  });
});
