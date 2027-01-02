import {RecordedGrade} from '@/domain/joinQueue/hazard';
import {AchievementValues, PreviousBest} from '@/domain/salmon/celebration';
import {SalmonImportRequest} from '@/domain/salmon/importRequest';
import {BossCount, NewSalmonJob, SalmonGrade, SalmonJob, SalmonJobKind, SalmonSession, SalmonTotals} from '@/domain/salmon/job';
import {SalmonJobDetails} from '@/domain/salmon/jobDetails';
import {SalmonScheduleData} from '@/domain/salmon/schedule';
import {TeamScore} from '@/domain/stream/importedScore';

import {SalmonReviewJob, SalmonSessionWithTotals} from './dto';

/** 記録するバイト。playedAt（イカリング3の日時）と details は、取り込んだバイトだけが持つ */
export interface SalmonJobRecord {
    sessionId: number;
    createdAt: number;
    job: NewSalmonJob;
    playedAt: string | null;
    details: SalmonJobDetails | null;
}

/** セッションとバイトの記録 */
export interface SalmonJobRepository {
    /** 最後に開始したセッション（「現在のセッション」） */
    findCurrentSession(): SalmonSession | null;
    findSession(id: number): SalmonSession | null;
    addSession(title: string, startedAt: number): SalmonSession;
    /** 新しい順 */
    listSessions(): SalmonSessionWithTotals[];
    /** 詳細も含めて記録する。途中で失敗したら何も残さない */
    addJob(record: SalmonJobRecord): SalmonJob;
    /** 日時・詳細は残して値を直す。詳細があれば自分の行の数も合わせる。無ければ false */
    updateJob(id: number, job: NewSalmonJob): boolean;
    /** 無ければ false */
    removeJob(id: number): boolean;
    /** 新しい順 */
    listJobs(sessionId: number): SalmonJob[];
    totalsOf(sessionId: number): SalmonTotals;
    /** オオモノごとの数。詳細を取り込んでいないバイトは入らない */
    bossCountsOfJob(jobId: number): BossCount[];
    bossCountsOfSession(sessionId: number): BossCount[];
    /** createdAt 以降に記録したバイトの支給ブキ（古い順） */
    listSuppliedWeapons(createdAt: number): {at: number; weapons: string[]}[];
    /** 取り込んだバイトの日時（イカリング3の表示。新しい順） */
    listPlayedAt(limit: number): string[];
    /** その日時のバイトを取り込んだか */
    isRecorded(playedAt: string): boolean;
    /** バイトの値と、同じセッションのそれより前のバイトの最大（お祝いの判定に使う） */
    findWithPreviousBest(jobId: number): {job: AchievementValues; previous: PreviousBest} | null;
    /** 取り込んだバイトのうち、この種類で、チームの金イクラを読めたもの */
    listTeamScores(kind: SalmonJobKind): TeamScore[];
    /** 最後に記録したバイトのうち、評価を読めたもの（いつものバイトだけに出る） */
    findLatestGrade(): RecordedGrade | null;
}

/** リザルトの取り込みの依頼 */
export interface SalmonImportRepository {
    find(id: number): SalmonImportRequest | null;
    /** 処理待ち・取り込み中の依頼（古いもの） */
    findActive(): SalmonImportRequest | null;
    add(requestedAt: number): SalmonImportRequest;
    /** 処理待ちの依頼（古い順） */
    listPending(): SalmonImportRequest[];
    /** 新しい順 */
    list(limit: number): SalmonImportRequest[];
    /** before より前の処理待ちの依頼を失敗にする */
    failPendingBefore(before: number, completedAt: number, error: string): void;
    /** before より前に始めて、取り込み中のままの依頼を失敗にする */
    failProcessingBefore(before: number, completedAt: number, error: string): void;
    /** 処理待ちの依頼を取り込み中にする。処理待ちでなければ false */
    start(id: number, startedAt: number): boolean;
    fail(id: number, result: {error: string; captures: string[]}, completedAt: number): void;
    succeed(id: number, result: {jobId: number; playedAt: string; recordedCount: number; captures: string[]}, completedAt: number): void;
}

/** 振り返りの集計に使うバイト */
export interface SalmonReviewRecord extends SalmonReviewJob {
    grade: SalmonGrade | null;
    teamGoldenEggs: number | null;
    jobKind: SalmonJobKind | null;
}

/** 振り返りの集計（取り込んだバイトだけにある列・子テーブル）。味方の名前は読まない */
export interface SalmonReviewQuery {
    /** 古い順 */
    listJobs(sessionId: number): SalmonReviewRecord[];
    /** 詳細を取り込んだバイトの合計 */
    detailTotals(sessionId: number): {
        detailedJobs: number;
        jobPoints: number;
        maxHazardLevel: number | null;
        scales: {bronze: number; silver: number; gold: number};
        kings: {appeared: number; defeated: number};
    };
    /** 自分の行の合計 */
    selfTotals(sessionId: number): {powerEggs: number; rescues: number; goldenAssists: number};
    /** オオモノの欄を読めたバイトの数 */
    countBossJobs(sessionId: number): number;
    /** 次のセッションの開始。今のセッションなら null */
    nextSessionStart(sessionId: number): number | null;
}

/** サーモンランのスケジュール（外部の API） */
export interface SalmonScheduleProvider {
    /** 取得に失敗したら直前に取れた値。一度も取れていなければ null */
    get(): Promise<SalmonScheduleData | null>;
    /** 待たずに今のキャッシュを返す（無ければ null）。期限切れなら裏で取り直す */
    peek(): SalmonScheduleData | null;
}
