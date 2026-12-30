// 取り込んだバイトから、スコア表示に入れる値を決める
import {SalmonJobKind} from '@/domain/salmon/job';
import {SalmonJobDetails} from '@/domain/salmon/jobDetails';
import {parsePlayedAt} from '@/domain/salmon/playedAt';
import {SalmonScheduleData, SalmonScheduleEntry} from '@/domain/salmon/schedule';

import {GRADE_SCORE_LABEL, HIGH_SCORE_LABEL, ScoreDisplay, formatGrade} from './scoreDisplay';

/** 取り込んだバイトの、チームの金イクラ納品数 */
export interface TeamScore {
    playedAt: string;
    teamGoldenEggs: number;
    cleared: boolean;
}

/** ハイスコアで表示するバイト。シフトの区切り（スケジュール）と、そのシフトの記録が要る */
export const usesHighScore = (kind: SalmonJobKind | null): kind is 'bigRun' | 'teamContest' => kind === 'bigRun' || kind === 'teamContest';

/**
 * シフト（スケジュールの 1 枠）の中で記録したバイト（scores。kind のものだけを渡す）の、チームの金イクラ納品数の最大。無ければ null。
 * バイトチームコンテストはクリアしたバイトだけ（ゲーム内のハイスコアと同じ）、ビッグランは失敗したバイトも数える
 */
export function getShiftHighScore(kind: SalmonJobKind, shift: Pick<SalmonScheduleEntry, 'startTime' | 'endTime'>, scores: TeamScore[]): number | null {
    const inShift = scores.filter(({playedAt, cleared}) => {
        const time = parsePlayedAt(playedAt);
        return (cleared || kind !== 'teamContest') && time !== null && shift.startTime <= time && time < shift.endTime;
    });
    return inShift.length === 0 ? null : Math.max(...inShift.map((s) => s.teamGoldenEggs));
}

/**
 * 取り込んだバイト（記録済み）から、スコア表示に入れる値を決める。決められなければ null（今の表示を変えない）。
 * schedule と scores（同じ種類のバイトの記録）は、ビッグラン・バイトチームコンテスト（usesHighScore）のときだけ使う
 */
export function computeScoreDisplay(
    job: {jobKind: SalmonJobKind | null; playedAt: string; details: SalmonJobDetails | null},
    schedule: SalmonScheduleData | null,
    scores: TeamScore[],
): ScoreDisplay | null {
    if (job.jobKind === 'regular') {
        const grade = formatGrade(job.details?.gradeName ?? null, job.details?.gradePoint ?? null);
        return grade === null ? null : {scoreLabel: GRADE_SCORE_LABEL, scoreValue: grade};
    }
    if (job.jobKind === null || !schedule) return null;
    const time = parsePlayedAt(job.playedAt);
    const shift = time === null ? undefined : schedule.entries.find((e) => e.kind === job.jobKind && e.startTime <= time && time < e.endTime);
    if (!shift) return null;
    const highScore = getShiftHighScore(job.jobKind, shift, scores);
    return highScore === null ? null : {scoreLabel: HIGH_SCORE_LABEL, scoreValue: String(highScore)};
}
