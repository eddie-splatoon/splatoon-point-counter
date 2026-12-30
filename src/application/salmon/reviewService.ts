// 配信の最後に出す振り返り（/api/salmon/review）の集計
import {ClipRepository} from '@/application/clip/ports';
import {SettingsStore} from '@/application/shared/ports';
import {compareBossCounts} from '@/domain/salmon/bossRanking';
import {MAX_WAVE, TEAM_CONTEST_MAX_WAVE} from '@/domain/salmon/job';
import {SidePanelSettings} from '@/domain/sidePanel/settings';

import {SalmonSessionReview, SalmonSummary, SalmonTeamHighScore} from './dto';
import {SalmonJobRepository, SalmonReviewQuery, SalmonReviewRecord} from './ports';
import {SalmonRecordService} from './recordService';
import {WeaponCardService} from './weaponCardService';

// 支給ブキの回数を何位まで返すか
export const REVIEW_WEAPON_LIMIT = 5;
// チームの金イクラ納品数のハイスコアを何位まで返すか
export const REVIEW_HIGH_SCORE_LIMIT = 5;

const EMPTY_REVIEW: Omit<SalmonSessionReview, 'session' | 'totals'> = {
    jobs: [],
    detailedJobs: 0,
    powerEggs: 0,
    rescues: 0,
    goldenAssists: 0,
    jobPoints: 0,
    maxHazardLevel: null,
    scales: {bronze: 0, silver: 0, gold: 0},
    firstGrade: null,
    lastGrade: null,
    waveFailures: Array.from({length: MAX_WAVE}, () => 0),
    kings: {appeared: 0, defeated: 0},
    bosses: [],
    bossJobs: 0,
    bestJobId: null,
    bestBossJobId: null,
    teamHighScores: [],
    weapons: [],
    newWeapons: [],
    challenges: null,
    clips: 0,
};

/** WAVE ごとに失敗した数。バイトチームコンテストのバイトがあれば WAVE 5 まで並べる */
function countWaveFailures(jobs: SalmonReviewRecord[]): number[] {
    const waveCount = jobs.some((job) => job.jobKind === 'teamContest') ? TEAM_CONTEST_MAX_WAVE : MAX_WAVE;
    return Array.from({length: waveCount}, (_, i) => jobs.filter((job) => !job.cleared && job.waveReached === i + 1).length);
}

/** 値がいちばん大きいバイト（同じ数なら先に遊んだバイト）。0 だけなら null */
function bestJobId(jobs: SalmonReviewRecord[], value: (job: SalmonReviewRecord) => number): number | null {
    const best = jobs.reduce<SalmonReviewRecord | null>((top, job) => (top === null || value(job) > value(top) ? job : top), null);
    return best && value(best) > 0 ? best.id : null;
}

/** チームの金イクラ納品数の多い順（同じ納品数なら先に遊んだバイトが上） */
const rankTeamScores = (jobs: SalmonReviewRecord[]): SalmonTeamHighScore[] =>
    jobs
        .flatMap(({id, teamGoldenEggs, hazardLevel, cleared}, i) =>
            (teamGoldenEggs === null ? [] : [{jobId: id, jobNumber: i + 1, teamGoldenEggs, hazardLevel, cleared}]))
        .sort((a, b) => b.teamGoldenEggs - a.teamGoldenEggs || a.jobNumber - b.jobNumber)
        .slice(0, REVIEW_HIGH_SCORE_LIMIT);

/** 支給された回数の多いブキ */
function rankWeapons(jobs: SalmonSummary['jobs']): {key: string; count: number}[] {
    const counts = new Map<string, number>();
    for (const job of jobs) {
        for (const key of job.weapons) counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return [...counts].map(([key, count]) => ({key, count}))
        .sort((a, b) => b.count - a.count)
        .slice(0, REVIEW_WEAPON_LIMIT);
}

export function createSalmonReviewService({records, jobs: repository, query, weaponCard, clips, sidePanel}: {
    records: Pick<SalmonRecordService, 'getSummary'>;
    jobs: Pick<SalmonJobRepository, 'findCurrentSession' | 'bossCountsOfSession'>;
    query: SalmonReviewQuery;
    weaponCard: Pick<WeaponCardService, 'getCard'>;
    clips: Pick<ClipRepository, 'countCreated'>;
    sidePanel: Pick<SettingsStore<SidePanelSettings>, 'load'>;
}) {
    /** 本日のお題の達成数。お題は今の設定にしか無いので、今のセッションのときだけ出す */
    function countChallenges(sessionId: number): {done: number; total: number} | null {
        if (repository.findCurrentSession()?.id !== sessionId) return null;
        const {challenges} = sidePanel.load();
        return challenges.length > 0 ? {done: challenges.filter((c) => c.done).length, total: challenges.length} : null;
    }

    /** 振り返り。sessionId を省略すると今のセッション（無ければ session: null）。指定したセッションが無ければ null */
    function getReview(sessionId?: number): SalmonSessionReview | null {
        const {session, totals, jobs: recorded} = records.getSummary(sessionId);
        if (!session) return sessionId === undefined ? {session: null, totals, ...EMPTY_REVIEW} : null;

        const jobs = query.listJobs(session.id);
        const detail = query.detailTotals(session.id);
        const self = query.selfTotals(session.id);
        const graded = jobs.flatMap((job) => job.grade ?? []);
        const end = query.nextSessionStart(session.id) ?? Number.MAX_SAFE_INTEGER;
        return {
            session,
            totals,
            jobs: jobs.map(({id, goldenEggs, bossKills, deaths, cleared, waveReached, stage, hazardLevel}) =>
                ({id, goldenEggs, bossKills, deaths, cleared, waveReached, stage, hazardLevel})),
            detailedJobs: detail.detailedJobs,
            powerEggs: self.powerEggs,
            rescues: self.rescues,
            goldenAssists: self.goldenAssists,
            jobPoints: detail.jobPoints,
            maxHazardLevel: detail.maxHazardLevel,
            scales: detail.scales,
            firstGrade: graded[0] ?? null,
            lastGrade: graded[graded.length - 1] ?? null,
            waveFailures: countWaveFailures(jobs),
            kings: detail.kings,
            bosses: repository.bossCountsOfSession(session.id).sort(compareBossCounts),
            bossJobs: query.countBossJobs(session.id),
            bestJobId: bestJobId(jobs, (job) => job.goldenEggs),
            bestBossJobId: bestJobId(jobs, (job) => job.bossKills),
            teamHighScores: rankTeamScores(jobs),
            weapons: rankWeapons(recorded),
            newWeapons: weaponCard.getCard().obtained.filter(({at}) => at >= session.startedAt && at < end).map((w) => w.key),
            challenges: countChallenges(session.id),
            clips: clips.countCreated(session.startedAt, end),
        };
    }

    return {getReview};
}
