import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { joinQueueService, salmonRecordService, salmonSchedule } from '@/composition/container';
import { resetForTest } from '@/composition/testing';
import { JOIN_QUEUE_MAX_ENTRIES } from '@/domain/joinQueue/queue';
import { SalmonJobDetails } from '@/domain/salmon/jobDetails';
import { openDb, replaceDb } from '@/infrastructure/sqlite/connection';

const {
  callNext, cancel, close, getPanelView, getPublicView, getStats, open, remove, removeByMessage, setReconnectedAt, setStreamerRating,
} = joinQueueService;
const join = (userId: string, args = '', userName = `Viewer${userId}`) =>
  joinQueueService.join({ userId, userName, messageId: `m-${userId}`, args }, 1000);

beforeEach(() => {
  resetForTest();
  // 外部のスケジュール API につながない
  vi.spyOn(salmonSchedule, 'peek').mockReturnValue(null);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('join', () => {
  it('ignores joins while the queue is closed, without replying', () => {
    expect(join('1', 'でんせつ820')).toEqual({ result: 'closed', position: null, reply: null });
    expect(getPublicView().entries).toEqual([]);
  });

  it('adds people in order and replies with their position', () => {
    open();
    expect(join('1', 'でんせつ820')).toMatchObject({ result: 'joined', position: 1 });
    const second = join('2');
    expect(second).toMatchObject({ result: 'joined', position: 2 });
    expect(second.reply).toContain('（2 番目）');
    expect(getPublicView().entries).toEqual([{ position: 1, userName: 'Viewer1' }, { position: 2, userName: 'Viewer2' }]);
  });

  it('keeps one slot per person and overwrites the rating, keeping the order', () => {
    open();
    join('1', 'たつじん 40');
    join('2');
    expect(join('1', 'でんせつ820')).toMatchObject({ result: 'updated', position: 1 });
    const { entries } = getPanelView();
    expect(entries.map((e) => e.userId)).toEqual(['1', '2']);
    expect(entries[0].rating).toEqual({ tier: 8, points: 820, note: null });
    expect(entries[0].joinedAt).toBe(1000);
  });

  it('accepts unreadable ratings as unknown and adds how to write to the reply', () => {
    open();
    const result = join('1', 'あいうえお');
    expect(result.result).toBe('joined');
    expect(result.reply).toContain('書き方: !参加 でんせつ820');
    expect(getPanelView().entries[0]).toMatchObject({ rating: null, unreadable: true });
  });

  it('refuses new people when the queue is full but lets people in it rewrite', () => {
    open();
    for (let i = 1; i <= JOIN_QUEUE_MAX_ENTRIES; i++) join(String(i));
    expect(join('new')).toMatchObject({ result: 'full', position: null });
    expect(join('1', 'でんせつ')).toMatchObject({ result: 'updated' });
  });

  it('ignores chatter written right after !参加 that is not a rating, but accepts a rating written that way', () => {
    open();
    expect(joinQueueService.join({ userId: '1', userName: 'A', messageId: 'm', args: 'したい', attached: true })).toEqual({ result: 'ignored', position: null, reply: null });
    expect(joinQueueService.join({ userId: '1', userName: 'A', messageId: 'm', args: 'でんせつ820', attached: true })).toMatchObject({ result: 'joined' });
    expect(getPublicView().entries).toHaveLength(1);
  });

  it('sanitizes the display name and falls back to the user id', () => {
    open();
    join('1', '', 'Viewer‮A');
    join('2', '', '​');
    expect(getPublicView().entries.map((e) => e.userName)).toEqual(['ViewerA', '2']);
  });

  it('shows only numbers and names to the stream, and ratings only to the panel', () => {
    open();
    join('1', 'でんせつ820');
    expect(JSON.stringify(getPublicView())).not.toContain('820');
    expect(getPanelView().entries[0].rating?.points).toBe(820);
    expect(JSON.stringify(getPanelView())).not.toContain('m-1');
  });
});

describe('cancel', () => {
  it('removes the person and replies, or does nothing when they are not in the queue', () => {
    open();
    join('1');
    expect(cancel('1')).toEqual({ result: 'cancelled', position: null, reply: 'Viewer1 さん、受付を取り消しました。' });
    expect(cancel('1')).toEqual({ result: 'notFound', position: null, reply: null });
  });
});

describe('callNext / remove / close', () => {
  it('calls the first person and clears the current person when the queue is empty', () => {
    open();
    join('1');
    join('2');
    callNext();
    expect(getPublicView()).toMatchObject({ current: 'Viewer1', entries: [{ position: 1, userName: 'Viewer2' }] });
    callNext();
    callNext();
    expect(getPublicView()).toMatchObject({ current: null, entries: [] });
  });

  it('removes someone from the queue or the current person', () => {
    open();
    join('1');
    join('2');
    callNext();
    expect(remove('2')).toBe(true);
    expect(remove('1')).toBe(true);
    expect(remove('1')).toBe(false);
    expect(getPublicView()).toMatchObject({ current: null, entries: [] });
  });

  it('clears the queue and stops accepting when closed', () => {
    open();
    join('1');
    callNext();
    join('2');
    const before = getPublicView().revision;
    close();
    expect(getPublicView()).toEqual({ open: false, current: null, entries: [], hazard: null, guide: null, revision: before + 1 });
  });
});

const recordGrade = (gradeName: string, gradePoint: number, playedAt: string) => salmonRecordService.addJob(
  { goldenEggs: 50, bossKills: 20, deaths: 1, cleared: true, waveReached: 3, stage: '', weapons: [], jobKind: 'regular' },
  1000, playedAt, {
    hazardLevel: 200, gradeName, gradePoint, jobPoint: null, jobScore: null, jobRate: null, clearBonus: null,
    teamGoldenEggs: null, teamPowerEggs: null, scaleBronze: null, scaleSilver: null, scaleGold: null, kingName: null, kingDefeated: null,
    waves: [], players: [], bosses: [],
  } satisfies SalmonJobDetails,
);

describe('room hazard', () => {
  it('takes the latest recorded grade of the streamer', () => {
    expect(getPanelView().streamer).toBeNull();
    recordGrade('たつじん+2', 40, '2026/11/16 20:00');
    recordGrade('でんせつ', 820, '2026/11/16 20:10');
    expect(getPanelView().streamer).toEqual({ rating: { tier: 8, points: 820, note: null }, ratedAt: Date.parse('2026-11-16T11:10:00Z'), source: 'record' });
  });

  it('estimates from the streamer, the current person and the queue, showing only the rounded value to the stream', () => {
    recordGrade('でんせつ', 820, '2026/11/16 20:10');
    open();
    join('1', 'たつじん 40');
    join('2', '');
    callNext();
    // (1620 + 440) / 2 = 1030 → 206% → 約 210%。2 は不明、野良 1 人
    expect(getPublicView().hazard).toEqual({ value: 210, unknown: 1, wild: 1 });
    expect(getPanelView()).toMatchObject({
      streamer: { source: 'record' }, room: { estimate: 206, counted: 2 }, recommended: { practice: 90, normal: 205, challenge: 333 },
    });
  });

  it('lets the streamer type a rating that wins over the record, and go back to the record', () => {
    expect(setStreamerRating('あいうえお')).toBe(false);
    expect(setStreamerRating('たつじん+3 50', 5)).toBe(true);
    expect(getPanelView().streamer).toEqual({ rating: { tier: 7, points: 50, note: null }, ratedAt: 5, source: 'manual' });
    // エポックミリ秒の 0
    recordGrade('でんせつ', 820, '1970/1/1 09:00');
    expect(getPanelView().streamer).toEqual({ rating: { tier: 7, points: 50, note: null }, ratedAt: 5, source: 'manual' });
    expect(setStreamerRating(null)).toBe(true);
    expect(getPanelView().streamer?.source).toBe('record');
  });

  it('uses the record again when a job is imported after the typed rating', () => {
    recordGrade('でんせつ', 820, '1970/1/1 09:00');
    setStreamerRating('でんせつ820', 100);
    expect(getPanelView().streamer).toMatchObject({ rating: { points: 820 }, source: 'manual' });
    recordGrade('でんせつ', 840, '1970/1/1 09:01');
    expect(getPanelView().streamer).toMatchObject({ rating: { points: 840 }, source: 'record' });
  });

  it('counts the ratings declared before the current regular shift as stale, without waiting for the schedule', () => {
    const shift = (kind: 'regular' | 'bigRun', startTime: number) =>
      ({ kind, startTime, endTime: 100_000, stage: { name: '', image: '' }, weapons: [] });
    vi.mocked(salmonSchedule.peek).mockReturnValue({ entries: [shift('regular', 2000), shift('bigRun', 500)], fetchedAt: 0 });
    open();
    join('1', 'でんせつ820');
    joinQueueService.join({ userId: '2', userName: 'B', messageId: 'm', args: 'でんせつ820' }, 3000);
    expect(getPanelView(4000)).toMatchObject({ shiftStart: 2000, room: { counted: 2, stale: 1 } });
    // シフトの時間の外なら、区切りはわからない（古い扱いにしない）
    expect(getPanelView(200_000)).toMatchObject({ shiftStart: null, room: { stale: 0 } });
  });

  it('updates when the rating was declared on rewriting', () => {
    open();
    joinQueueService.join({ userId: '1', userName: 'A', messageId: 'm', args: 'たつじん 40' }, 10);
    joinQueueService.join({ userId: '1', userName: 'A', messageId: 'm', args: 'たつじん 50' }, 20);
    expect(getPanelView().entries[0]).toMatchObject({ joinedAt: 10, ratedAt: 20 });
  });
});

describe('moderation', () => {
  it('removes the person who joined with a deleted message, even after being called', () => {
    open();
    join('1');
    join('2');
    expect(removeByMessage('m-2')).toBe(true);
    expect(removeByMessage('m-2')).toBe(false);
    callNext();
    expect(removeByMessage('m-1')).toBe(true);
    expect(getPublicView()).toMatchObject({ current: null, entries: [] });
  });

  it('shows and dismisses the reconnect notice, and forgets it when a new window opens', () => {
    setReconnectedAt(123);
    expect(getPanelView().reconnectedAt).toBe(123);
    setReconnectedAt(null);
    expect(getPanelView().reconnectedAt).toBeNull();
    setReconnectedAt(456);
    open();
    expect(getPanelView().reconnectedAt).toBeNull();
  });
});

describe('join stats', () => {
  const DAY = 24 * 60 * 60_000;

  it('keeps only the counts of each window when closed', () => {
    open(1_000);
    join('1');
    join('2');
    join('3');
    callNext();
    join('1');
    cancel('3');
    callNext();
    callNext();
    close(5_000);

    expect(getStats(5_000)).toEqual([{ openedAt: 1_000, closedAt: 5_000, joined: 3, called: 2, repeated: 1 }]);
    expect(JSON.stringify(getStats(5_000))).not.toContain('Viewer');
  });

  it('records nothing when closed without opening, and shows only the last 28 days, newest first', () => {
    close(1_000);
    expect(getStats(1_000)).toEqual([]);
    open(0);
    close(DAY);
    open(30 * DAY);
    close(30 * DAY + 1);
    open(31 * DAY);
    close(31 * DAY + 1);

    expect(getStats(31 * DAY + 1).map((w) => w.openedAt)).toEqual([31 * DAY, 30 * DAY]);
    expect(getPanelView().history.length).toBeLessThanOrEqual(2);
  });

  it('still closes the queue when the counts cannot be saved', () => {
    open(1_000);
    join('1');
    const db = openDb(':memory:');
    db.exec('DROP TABLE app_state');
    replaceDb(db);
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    close(2_000);
    expect(getPublicView()).toMatchObject({ open: false, entries: [] });
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it('does not restart the window when opened twice', () => {
    open(1_000);
    join('1');
    open(2_000);
    close(3_000);
    expect(getStats(3_000)).toEqual([{ openedAt: 1_000, closedAt: 3_000, joined: 1, called: 0, repeated: 0 }]);
  });
});
