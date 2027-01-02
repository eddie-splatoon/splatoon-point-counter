// サーモンランのセッションとバイトの記録（salmon_sessions・salmon_jobs と、詳細の子テーブル）
import {SalmonJobRecord, SalmonJobRepository} from '@/application/salmon/ports';
import {isSalmonBossKey} from '@/domain/salmon/bosses';
import {PreviousBest} from '@/domain/salmon/celebration';
import {BossCount, NewSalmonJob, SalmonJob, SalmonSession, SalmonTotals, isSalmonJobKind} from '@/domain/salmon/job';
import {SalmonJobDetails} from '@/domain/salmon/jobDetails';
import {isSalmonWeaponKey} from '@/domain/salmon/weapons';

import {getDb} from './connection';
import {inTransaction} from './transaction';

interface SessionRow {
    id: number;
    started_at: number;
    title: string;
}

interface JobRow {
    id: number;
    session_id: number;
    created_at: number;
    golden_eggs: number;
    boss_kills: number;
    deaths: number;
    cleared: number;
    wave_reached: number;
    stage: string;
    weapons: string;
    job_kind: string | null;
}

const toSession = (row: SessionRow): SalmonSession => ({id: row.id, startedAt: row.started_at, title: row.title});

const toJob = (row: JobRow): SalmonJob => ({
    id: row.id,
    sessionId: row.session_id,
    createdAt: row.created_at,
    goldenEggs: row.golden_eggs,
    bossKills: row.boss_kills,
    deaths: row.deaths,
    cleared: row.cleared === 1,
    waveReached: row.wave_reached,
    stage: row.stage,
    weapons: parseStoredWeapons(row.weapons),
    jobKind: isSalmonJobKind(row.job_kind) ? row.job_kind : null,
});

/** 保存済みのブキ。壊れた JSON や、定義から消えたブキは捨てる */
function parseStoredWeapons(value: string): string[] {
    try {
        const parsed: unknown = JSON.parse(value);
        return Array.isArray(parsed) ? parsed.filter(isSalmonWeaponKey) : [];
    } catch {
        return [];
    }
}

const TOTALS_COLUMNS = `
    COUNT(j.id) AS jobs,
    COALESCE(SUM(j.golden_eggs), 0) AS goldenEggs,
    COALESCE(SUM(j.boss_kills), 0) AS bossKills,
    COALESCE(SUM(j.deaths), 0) AS deaths,
    COALESCE(SUM(j.cleared), 0) AS clears,
    COALESCE(SUM(1 - j.cleared), 0) AS failures`;

const toTotals = (row: Record<string, unknown>): SalmonTotals => ({
    jobs: Number(row.jobs),
    goldenEggs: Number(row.goldenEggs),
    bossKills: Number(row.bossKills),
    deaths: Number(row.deaths),
    clears: Number(row.clears),
    failures: Number(row.failures),
});

const toBossCounts = (rows: Record<string, unknown>[]): BossCount[] =>
    rows.filter((row) => isSalmonBossKey(row.boss)).map((row) => ({
        boss: row.boss as string,
        selfKills: Number(row.selfKills),
        teamKills: Number(row.teamKills),
        appearances: Number(row.appearances),
    }));

function addJob({sessionId, createdAt, job, playedAt, details}: SalmonJobRecord): SalmonJob {
    // 詳細は子テーブルにも書くので、途中で失敗したら記録ごと戻す
    return inTransaction(() => {
        const result = getDb().prepare(`
            INSERT INTO salmon_jobs (
                session_id, created_at, golden_eggs, boss_kills, deaths, cleared, wave_reached, stage, weapons, played_at, job_kind,
                hazard_level, grade_name, grade_point, job_point, job_score, job_rate_x100, clear_bonus,
                team_golden_eggs, team_power_eggs, scale_bronze, scale_silver, scale_gold, king_name, king_defeated)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
            sessionId, createdAt, job.goldenEggs, job.bossKills, job.deaths, job.cleared ? 1 : 0, job.waveReached, job.stage, JSON.stringify(job.weapons), playedAt, job.jobKind,
            details?.hazardLevel ?? null, details?.gradeName ?? null, details?.gradePoint ?? null, details?.jobPoint ?? null,
            details?.jobScore ?? null, details?.jobRate == null ? null : Math.round(details.jobRate * 100), details?.clearBonus ?? null,
            details?.teamGoldenEggs ?? null, details?.teamPowerEggs ?? null, details?.scaleBronze ?? null, details?.scaleSilver ?? null,
            details?.scaleGold ?? null, details?.kingName ?? null, details?.kingDefeated == null ? null : details.kingDefeated ? 1 : 0,
        );
        const id = Number(result.lastInsertRowid);
        if (details) insertDetailRows(id, details);
        return {...job, id, sessionId, createdAt};
    });
}

function insertDetailRows(jobId: number, details: SalmonJobDetails): void {
    const db = getDb();
    const wave = db.prepare(`
        INSERT INTO salmon_job_waves (job_id, wave, delivered, quota, water_level, event, golden_appearances, specials_used)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
    for (const w of details.waves) {
        wave.run(jobId, w.wave, w.delivered, w.quota, w.waterLevel, w.event, w.goldenAppearances, w.specialsUsed);
    }
    const player = db.prepare(`
        INSERT INTO salmon_job_players (job_id, position, name, boss_kills, golden_eggs, golden_assists, power_eggs, rescues, rescued, weapons, special)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    for (const p of details.players) {
        player.run(jobId, p.position, p.name, p.bossKills, p.goldenEggs, p.goldenAssists, p.powerEggs, p.rescues, p.rescued, JSON.stringify(p.weapons), p.special);
    }
    const boss = db.prepare('INSERT INTO salmon_job_bosses (job_id, boss, appearances, team_kills, self_kills) VALUES (?, ?, ?, ?, ?)');
    for (const b of details.bosses) boss.run(jobId, b.boss, b.appearances, b.teamKills, b.selfKills);
}

function updateJob(id: number, job: NewSalmonJob): boolean {
    const db = getDb();
    return inTransaction(() => {
        const changes = Number(db.prepare(`
            UPDATE salmon_jobs SET golden_eggs = ?, boss_kills = ?, deaths = ?, cleared = ?, wave_reached = ?, stage = ?, weapons = ?, job_kind = ?
            WHERE id = ?`).run(
            job.goldenEggs, job.bossKills, job.deaths, job.cleared ? 1 : 0, job.waveReached, job.stage, JSON.stringify(job.weapons), job.jobKind, id,
        ).changes);
        if (changes > 0) {
            // 詳細を取り込んだバイトは、自分の行（position 0）の数も合わせる（振り返りの集計とずれないように）
            db.prepare('UPDATE salmon_job_players SET golden_eggs = ?, boss_kills = ?, rescued = ? WHERE job_id = ? AND position = 0')
                .run(job.goldenEggs, job.bossKills, job.deaths, id);
        }
        return changes > 0;
    });
}

export const salmonJobRepository: SalmonJobRepository = {
    findCurrentSession: () => {
        const row = getDb().prepare('SELECT * FROM salmon_sessions ORDER BY id DESC LIMIT 1').get() as SessionRow | undefined;
        return row ? toSession(row) : null;
    },
    findSession: (id) => {
        const row = getDb().prepare('SELECT * FROM salmon_sessions WHERE id = ?').get(id) as SessionRow | undefined;
        return row ? toSession(row) : null;
    },
    addSession: (title, startedAt) => {
        const result = getDb().prepare('INSERT INTO salmon_sessions (started_at, title) VALUES (?, ?)').run(startedAt, title);
        return {id: Number(result.lastInsertRowid), startedAt, title};
    },
    listSessions: () => {
        const rows = getDb().prepare(`
            SELECT s.*, ${TOTALS_COLUMNS}
            FROM salmon_sessions s LEFT JOIN salmon_jobs j ON j.session_id = s.id
            GROUP BY s.id ORDER BY s.id DESC`).all() as (SessionRow & Record<string, unknown>)[];
        return rows.map((row) => ({...toSession(row), totals: toTotals(row)}));
    },
    addJob,
    updateJob,
    removeJob: (id) => Number(getDb().prepare('DELETE FROM salmon_jobs WHERE id = ?').run(id).changes) > 0,
    listJobs: (sessionId) =>
        (getDb().prepare('SELECT * FROM salmon_jobs WHERE session_id = ? ORDER BY id DESC').all(sessionId) as unknown as JobRow[]).map(toJob),
    totalsOf: (sessionId) =>
        toTotals(getDb().prepare(`SELECT ${TOTALS_COLUMNS} FROM salmon_jobs j WHERE j.session_id = ?`).get(sessionId) as Record<string, unknown>),
    bossCountsOfJob: (jobId) => toBossCounts(getDb().prepare(`
        SELECT boss, self_kills AS selfKills, team_kills AS teamKills, appearances
        FROM salmon_job_bosses WHERE job_id = ?`).all(jobId) as Record<string, unknown>[]),
    bossCountsOfSession: (sessionId) => toBossCounts(getDb().prepare(`
        SELECT b.boss, SUM(b.self_kills) AS selfKills, SUM(b.team_kills) AS teamKills, SUM(b.appearances) AS appearances
        FROM salmon_job_bosses b JOIN salmon_jobs j ON j.id = b.job_id
        WHERE j.session_id = ? GROUP BY b.boss`).all(sessionId) as Record<string, unknown>[]),
    listSuppliedWeapons: (createdAt) => {
        const rows = getDb().prepare('SELECT created_at, weapons FROM salmon_jobs WHERE created_at >= ? ORDER BY created_at, id')
            .all(createdAt) as {created_at: number; weapons: string}[];
        return rows.map((row) => ({at: row.created_at, weapons: parseStoredWeapons(row.weapons)}));
    },
    listPlayedAt: (limit) => {
        const rows = getDb().prepare('SELECT played_at FROM salmon_jobs WHERE played_at IS NOT NULL ORDER BY id DESC LIMIT ?').all(limit) as {played_at: string}[];
        return rows.map((r) => r.played_at);
    },
    isRecorded: (playedAt) => getDb().prepare('SELECT 1 FROM salmon_jobs WHERE played_at = ?').get(playedAt) !== undefined,
    findWithPreviousBest: (jobId) => {
        const db = getDb();
        const job = db.prepare('SELECT session_id, golden_eggs, boss_kills, team_golden_eggs FROM salmon_jobs WHERE id = ?').get(jobId) as
            {session_id: number; golden_eggs: number; boss_kills: number; team_golden_eggs: number | null} | undefined;
        if (!job) return null;
        // MAX は対象の行が無ければ NULL（手入力のバイトはチームの金イクラが NULL）
        const previous = db.prepare(`
            SELECT MAX(golden_eggs) AS goldenEggs, MAX(boss_kills) AS bossKills, MAX(team_golden_eggs) AS teamGoldenEggs
            FROM salmon_jobs WHERE session_id = ? AND id < ?`).get(job.session_id, jobId) as unknown as PreviousBest;
        return {job: {goldenEggs: job.golden_eggs, bossKills: job.boss_kills, teamGoldenEggs: job.team_golden_eggs}, previous};
    },
    listTeamScores: (kind) => {
        const rows = getDb().prepare(`
            SELECT played_at, team_golden_eggs, cleared FROM salmon_jobs
            WHERE job_kind = ? AND played_at IS NOT NULL AND team_golden_eggs IS NOT NULL`)
            .all(kind) as {played_at: string; team_golden_eggs: number; cleared: number}[];
        return rows.map((row) => ({playedAt: row.played_at, teamGoldenEggs: row.team_golden_eggs, cleared: row.cleared === 1}));
    },
    findLatestGrade: () => {
        const row = getDb().prepare(`
            SELECT grade_name, grade_point, played_at FROM salmon_jobs
            WHERE grade_name IS NOT NULL ORDER BY id DESC LIMIT 1`)
            .get() as {grade_name: string; grade_point: number | null; played_at: string | null} | undefined;
        return row ? {gradeName: row.grade_name, gradePoint: row.grade_point, playedAt: row.played_at} : null;
    },
};
