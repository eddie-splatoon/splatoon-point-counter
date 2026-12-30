// 振り返りの集計の SQL。味方の名前（salmon_job_players.name）は読まない
import {SalmonReviewQuery} from '@/application/salmon/ports';
import {isSalmonJobKind} from '@/domain/salmon/job';

import {getDb} from './connection';

interface ReviewJobRow {
    id: number;
    golden_eggs: number;
    boss_kills: number;
    deaths: number;
    cleared: number;
    wave_reached: number;
    stage: string;
    hazard_level: number | null;
    grade_name: string | null;
    grade_point: number | null;
    team_golden_eggs: number | null;
    job_kind: string | null;
}

// 詳細を取り込んだバイト（キケン度が読めなかったバイトも、WAVE・プレイヤーの行があれば数える）
const DETAILED = `(j.hazard_level IS NOT NULL
    OR EXISTS (SELECT 1 FROM salmon_job_waves w WHERE w.job_id = j.id)
    OR EXISTS (SELECT 1 FROM salmon_job_players p WHERE p.job_id = j.id))`;

export const salmonReviewQuery: SalmonReviewQuery = {
    listJobs: (sessionId) => {
        const rows = getDb().prepare(`
            SELECT id, golden_eggs, boss_kills, deaths, cleared, wave_reached, stage, hazard_level, grade_name, grade_point, team_golden_eggs, job_kind
            FROM salmon_jobs WHERE session_id = ? ORDER BY id`).all(sessionId) as unknown as ReviewJobRow[];
        return rows.map((row) => ({
            id: row.id,
            goldenEggs: row.golden_eggs,
            bossKills: row.boss_kills,
            deaths: row.deaths,
            cleared: row.cleared === 1,
            waveReached: row.wave_reached,
            stage: row.stage,
            hazardLevel: row.hazard_level,
            grade: row.grade_name !== null && row.grade_point !== null ? {name: row.grade_name, point: row.grade_point} : null,
            teamGoldenEggs: row.team_golden_eggs,
            jobKind: isSalmonJobKind(row.job_kind) ? row.job_kind : null,
        }));
    },
    detailTotals: (sessionId) => {
        const row = getDb().prepare(`
            SELECT COUNT(*) AS detailedJobs,
                   COALESCE(SUM(job_point), 0) AS jobPoints,
                   MAX(hazard_level) AS maxHazardLevel,
                   COALESCE(SUM(scale_bronze), 0) AS bronze,
                   COALESCE(SUM(scale_silver), 0) AS silver,
                   COALESCE(SUM(scale_gold), 0) AS gold,
                   COALESCE(SUM(king_name IS NOT NULL), 0) AS kingsAppeared,
                   COALESCE(SUM(king_defeated = 1), 0) AS kingsDefeated
            FROM salmon_jobs j WHERE session_id = ? AND ${DETAILED}`).get(sessionId) as Record<string, number | null>;
        return {
            detailedJobs: Number(row.detailedJobs),
            jobPoints: Number(row.jobPoints),
            maxHazardLevel: row.maxHazardLevel === null ? null : Number(row.maxHazardLevel),
            scales: {bronze: Number(row.bronze), silver: Number(row.silver), gold: Number(row.gold)},
            kings: {appeared: Number(row.kingsAppeared), defeated: Number(row.kingsDefeated)},
        };
    },
    selfTotals: (sessionId) => {
        const row = getDb().prepare(`
            SELECT COALESCE(SUM(p.power_eggs), 0) AS powerEggs, COALESCE(SUM(p.rescues), 0) AS rescues, COALESCE(SUM(p.golden_assists), 0) AS goldenAssists
            FROM salmon_job_players p JOIN salmon_jobs j ON j.id = p.job_id
            WHERE j.session_id = ? AND p.position = 0`).get(sessionId) as Record<string, number>;
        return {powerEggs: Number(row.powerEggs), rescues: Number(row.rescues), goldenAssists: Number(row.goldenAssists)};
    },
    countBossJobs: (sessionId) => Number((getDb().prepare(`
        SELECT COUNT(DISTINCT b.job_id) AS n FROM salmon_job_bosses b JOIN salmon_jobs j ON j.id = b.job_id
        WHERE j.session_id = ?`).get(sessionId) as {n: number}).n),
    nextSessionStart: (sessionId) => {
        const next = getDb().prepare('SELECT started_at FROM salmon_sessions WHERE id > ? ORDER BY id LIMIT 1').get(sessionId) as {started_at: number} | undefined;
        return next?.started_at ?? null;
    },
};
