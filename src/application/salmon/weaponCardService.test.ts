// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest';

import { salmonRecordService, weaponCardService } from '@/composition/container';
import { resetForTest } from '@/composition/testing';
import { APP_STATE_KEYS, setAppState } from '@/infrastructure/sqlite/appState';

const { addJob, deleteJob } = salmonRecordService;
const { getCard, setManual, start } = weaponCardService;
const job = (weapons: string[]) => ({ goldenEggs: 30, bossKills: 12, deaths: 1, cleared: true, waveReached: 3, stage: '', weapons, jobKind: null });

beforeEach(resetForTest);

describe('weapon card', () => {
  it('is empty before anything is recorded', () => {
    expect(getCard()).toEqual({ startedAt: 0, total: 71, obtained: [] });
  });

  it('fills the weapons of recorded jobs once, in the order they were first obtained', () => {
    addJob(job(['sshooter', 'pablo']), 1000);
    addJob(job(['pablo', 'kuma_blaster', 'kuma_blaster']), 2000);

    expect(getCard().obtained).toEqual([
      { key: 'sshooter', at: 1000, source: 'job' },
      { key: 'pablo', at: 1000, source: 'job' },
      { key: 'kuma_blaster', at: 2000, source: 'job' },
    ]);
  });

  it('unfills a weapon when its job is deleted', () => {
    const recorded = addJob(job(['sshooter']), 1000);
    deleteJob(recorded.id);
    expect(getCard().obtained).toEqual([]);
  });

  it('fills and unfills weapons manually', () => {
    setManual('hokusai', true, 500);
    setManual('hokusai', true, 900); // 埋め直しても最初の時刻のまま
    expect(getCard().obtained).toEqual([{ key: 'hokusai', at: 500, source: 'manual' }]);

    setManual('hokusai', false);
    expect(getCard().obtained).toEqual([]);
  });

  it('treats a weapon filled both ways as from a job, keeping the earliest time', () => {
    setManual('sshooter', true, 500);
    addJob(job(['sshooter']), 1000);
    expect(getCard().obtained).toEqual([{ key: 'sshooter', at: 500, source: 'job' }]);

    // 手動分を外しても記録から埋まったまま
    setManual('sshooter', false);
    expect(getCard().obtained).toEqual([{ key: 'sshooter', at: 1000, source: 'job' }]);
  });

  it('starts a new card that ignores earlier jobs and manual fills', () => {
    addJob(job(['sshooter']), 1000);
    setManual('pablo', true, 1500);

    expect(start(2000)).toEqual({ startedAt: 2000, total: 71, obtained: [] });
    addJob(job(['nova']), 3000);
    expect(getCard().obtained.map((w) => w.key)).toEqual(['nova']);
  });

  it('ignores a broken saved state', () => {
    setAppState(APP_STATE_KEYS.weaponCard, { startedAt: 'x', manual: [{ key: 'unknown', at: 1 }, { key: 'pablo', at: -1 }, null] });
    expect(getCard()).toEqual({ startedAt: 0, total: 71, obtained: [] });
  });
});
