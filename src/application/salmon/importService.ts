// リザルトの取り込み。コントロールパネルが依頼し、取り込みスクリプト（tools/salmon-result/）が拾って結果を送る
import {Transaction} from '@/application/shared/ports';
import {ScoreDisplayService} from '@/application/stream/scoreDisplayService';
import {
    RECORDED_PLAYED_AT_LIMIT,
    SALMON_IMPORT_EXPIRED_ERROR,
    SALMON_IMPORT_PROCESSING_TTL_MS,
    SALMON_IMPORT_REQUEST_TTL_MS,
    SALMON_IMPORT_TIMED_OUT_ERROR,
    SalmonImportRequest,
} from '@/domain/salmon/importRequest';
import {ImportedJob, SalmonImportResult} from '@/domain/salmon/importResult';

import {SalmonCelebrationService} from './celebrationService';
import {SalmonRecordedJobs} from './dto';
import {SalmonImportRepository, SalmonJobRepository} from './ports';
import {SalmonRecordService} from './recordService';

export function createSalmonImportService({imports, jobs, records, scoreDisplay, celebration, transaction}: {
    imports: SalmonImportRepository;
    jobs: Pick<SalmonJobRepository, 'isRecorded' | 'listPlayedAt'>;
    records: Pick<SalmonRecordService, 'addJob' | 'getCurrentSession'>;
    scoreDisplay: Pick<ScoreDisplayService, 'updateFromImport'>;
    celebration: Pick<SalmonCelebrationService, 'celebrate'>;
    transaction: Transaction;
}) {
    /**
     * スクリプトが拾わなかった依頼と、取り込み中のまま止まった依頼を失敗にする
     * （後から起動したスクリプトが別のバイトを取り込まない・止まった依頼で新しい依頼を出せなくならないように）
     */
    function expireStale(now: number): void {
        imports.failPendingBefore(now - SALMON_IMPORT_REQUEST_TTL_MS, now, SALMON_IMPORT_EXPIRED_ERROR);
        imports.failProcessingBefore(now - SALMON_IMPORT_PROCESSING_TTL_MS, now, SALMON_IMPORT_TIMED_OUT_ERROR);
    }

    /** 取り込みを依頼する。処理待ち・取り込み中の依頼があればそれを返す（連打で同じバイトを重ねて取り込まない） */
    function request(now = Date.now()): SalmonImportRequest {
        expireStale(now);
        return imports.findActive() ?? imports.add(now);
    }

    /** 処理待ちの依頼（古い順） */
    function listPending(now = Date.now()): SalmonImportRequest[] {
        expireStale(now);
        return imports.listPending();
    }

    /** 依頼の一覧（新しい順） */
    function list(limit = 20, now = Date.now()): SalmonImportRequest[] {
        expireStale(now);
        return imports.list(limit);
    }

    /** 記録済みのバイトの日時（新しい順）と今のセッションの開始時刻。スクリプトが取りこぼしをどこまで遡るか決めるのに使う */
    const getRecordedJobs = (): SalmonRecordedJobs => ({
        playedAt: jobs.listPlayedAt(RECORDED_PLAYED_AT_LIMIT),
        sessionStartedAt: records.getCurrentSession()?.startedAt ?? null,
    });

    /** 記録していないバイトを、送られた順（古い順）に今のセッションに記録する。すべて記録済みなら false */
    function recordNewJobs(id: number, imported: ImportedJob[], captures: string[], now: number): boolean {
        const seen = new Set<string>();
        const newJobs = imported.filter(({playedAt}) => {
            if (seen.has(playedAt) || jobs.isRecorded(playedAt)) return false;
            seen.add(playedAt);
            return true;
        });
        if (newJobs.length === 0) return false;
        transaction(() => {
            const recorded = newJobs.map(({job, playedAt, details}) => records.addJob(job, now, playedAt, details));
            imports.succeed(id, {
                jobId: recorded[recorded.length - 1].id,
                playedAt: newJobs[newJobs.length - 1].playedAt,
                recordedCount: recorded.length,
                captures,
            }, now);
        });
        return true;
    }

    /** 記録したあとのおまけ（スコア表示の更新・お祝い）。失敗しても取り込みは成功とする */
    async function followUp(imported: ImportedJob[], jobId: number | null): Promise<{celebrated: boolean}> {
        try {
            await scoreDisplay.updateFromImport(imported);
        } catch (error) {
            console.error('Failed to update the score display from the imported job:', error);
        }
        try {
            return {celebrated: jobId !== null && celebration.celebrate(jobId)};
        } catch (error) {
            console.error('Failed to celebrate the imported job:', error);
            return {celebrated: false};
        }
    }

    /**
     * スクリプトからの報告で、依頼の状態を進める。processing は処理待ちの依頼だけ、結果は取り込み中の依頼だけに書き込める（それ以外は 'notFound'）。
     * succeeded なら、jobs（古い順。取りこぼしを含む）のうち記録していないバイトを、その順に今のセッションに記録し、
     * 最新のバイトに合わせてスコア表示（バイト評価・ハイスコア）を書き換え、本日の最高記録・オオモノ全処理が出ていれば祝う（celebrated）。
     * すべて記録済みなら何も記録せず 'duplicate'（イカリング3にまだ新しいバイトが反映されていない。スクリプトは待って読み直す）
     */
    async function report(id: number, result: SalmonImportResult, now = Date.now()): Promise<{import: SalmonImportRequest; celebrated: boolean} | 'notFound' | 'duplicate'> {
        expireStale(now);
        if (result.status === 'processing') {
            return imports.start(id, now) ? {import: imports.find(id)!, celebrated: false} : 'notFound';
        }
        if (imports.find(id)?.status !== 'processing') return 'notFound';
        if (result.status === 'failed') {
            imports.fail(id, result, now);
            return {import: imports.find(id)!, celebrated: false};
        }
        if (!recordNewJobs(id, result.jobs, result.captures, now)) return 'duplicate';
        const recorded = imports.find(id)!;
        return {import: recorded, ...await followUp(result.jobs, recorded.jobId)};
    }

    return {request, listPending, list, getRecordedJobs, report};
}
