import {BossCount, NewSalmonJob, SalmonGrade, SalmonJob, SalmonJobKind, SalmonSession, SalmonTotals} from '@/domain/salmon/job';
import {SalmonJobDetails} from '@/domain/salmon/jobDetails';
import {SalmonScheduleData} from '@/domain/salmon/schedule';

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
