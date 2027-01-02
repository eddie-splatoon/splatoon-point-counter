// サーモンランの記録（セッションとバイト）
import {rankBosses} from '@/domain/salmon/bossRanking';
import {EMPTY_TOTALS, NewSalmonJob, SalmonJob, SalmonSession} from '@/domain/salmon/job';
import {SalmonJobDetails} from '@/domain/salmon/jobDetails';

import {SalmonSummary} from './dto';
import {SalmonJobRepository} from './ports';

export type SalmonRecordService = ReturnType<typeof createSalmonRecordService>;

export function createSalmonRecordService({jobs: repository}: {jobs: SalmonJobRepository}) {
    /** セッション（配信）を始める。以降の記録はこのセッションに入る */
    const startSession = (title = '', now = Date.now()): SalmonSession => repository.addSession(title, now);

    /**
     * バイトを現在のセッションに記録する。セッションが無ければ自動で作る。
     * playedAt はイカリング3から取り込んだときのバイトの日時（二重に記録しないため。手入力では null）
     */
    function addJob(job: NewSalmonJob, now = Date.now(), playedAt: string | null = null, details: SalmonJobDetails | null = null): SalmonJob {
        const session = repository.findCurrentSession() ?? startSession('', now);
        return repository.addJob({sessionId: session.id, createdAt: now, job, playedAt, details});
    }

    /** セッションの記録と合計。sessionId を省略すると現在のセッション */
    function getSummary(sessionId?: number): SalmonSummary {
        const session = sessionId === undefined ? repository.findCurrentSession() : repository.findSession(sessionId);
        if (!session) return {session: null, lastJob: null, totals: EMPTY_TOTALS, jobs: [], bossRanking: {lastJob: [], session: []}};

        const jobs = repository.listJobs(session.id);
        const lastJob = jobs[0] ?? null;
        return {
            session,
            lastJob,
            totals: repository.totalsOf(session.id),
            jobs,
            bossRanking: {
                lastJob: lastJob ? rankBosses(repository.bossCountsOfJob(lastJob.id)) : [],
                session: rankBosses(repository.bossCountsOfSession(session.id)),
            },
        };
    }

    return {
        getCurrentSession: repository.findCurrentSession,
        listSessions: repository.listSessions,
        startSession,
        addJob,
        /** 記録の値を直す（取り込みの読み間違いなど）。日時が残るので、次の取り込みで同じバイトを二重に記録しない */
        updateJob: repository.updateJob,
        deleteJob: repository.removeJob,
        getSummary,
    };
}
