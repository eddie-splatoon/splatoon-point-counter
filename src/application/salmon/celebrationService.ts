// 記録したバイトで本日の最高記録・良い戦績が出たら、お祝いのテロップ・コメントを出す
import {TelopService} from '@/application/telop/telopService';
import {SalmonAchievement, formatCelebration, judgeAchievements} from '@/domain/salmon/celebration';

import {SalmonJobRepository} from './ports';

export type SalmonCelebrationService = ReturnType<typeof createSalmonCelebrationService>;

export function createSalmonCelebrationService({jobs, telop}: {
    jobs: Pick<SalmonJobRepository, 'findWithPreviousBest' | 'bossCountsOfJob'>;
    telop: Pick<TelopService, 'showCelebration'>;
}) {
    /** 記録したバイト（jobId）の戦績のうち、お祝いするもの */
    function detectAchievements(jobId: number): SalmonAchievement[] {
        const found = jobs.findWithPreviousBest(jobId);
        return found === null ? [] : judgeAchievements(found.job, found.previous, jobs.bossCountsOfJob(jobId));
    }

    /** お祝いするものがあればテロップ・コメントを出す。出したら true */
    function celebrate(jobId: number): boolean {
        const celebration = formatCelebration(detectAchievements(jobId));
        if (celebration === null) return false;
        telop.showCelebration(celebration);
        return true;
    }

    return {detectAchievements, celebrate};
}
