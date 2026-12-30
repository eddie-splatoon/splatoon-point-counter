// サーモンランの記録（バイトとセッション）の型・定数・入力の検証。取り込んだバイトの詳細は jobDetails.ts
import {SalmonScheduleKind} from './schedule';
import {MAX_JOB_WEAPONS, isSalmonWeaponKey} from './weapons';

// サーモンラン1回あたりの WAVE 数（クリア時の到達 WAVE）。バイトチームコンテストだけは TEAM_CONTEST_MAX_WAVE
export const MAX_WAVE = 3;
export const TEAM_CONTEST_MAX_WAVE = 5;

// バイトの種類（いつものバイト / ビッグラン / バイトチームコンテスト）。スケジュールの種類と同じ値
export type SalmonJobKind = SalmonScheduleKind;
export const SALMON_JOB_KINDS: readonly SalmonJobKind[] = ['regular', 'bigRun', 'teamContest'];
export const SALMON_JOB_KIND_LABELS: Record<SalmonJobKind, string> = {
    regular: 'いつものバイト',
    bigRun: 'ビッグラン',
    teamContest: 'バイトチームコンテスト',
};
export const isSalmonJobKind = (value: unknown): value is SalmonJobKind =>
    typeof value === 'string' && (SALMON_JOB_KINDS as readonly string[]).includes(value);

/** クリアしたときの WAVE 数。種類がわからない（手入力の以前の記録など）なら通常の 3 */
export const maxWaveFor = (kind: SalmonJobKind | null): number => (kind === 'teamContest' ? TEAM_CONTEST_MAX_WAVE : MAX_WAVE);
// 1回のバイトの金イクラ・オオモノ・デスの上限（入力ミスや異常値で合計が壊れないように）
export const MAX_COUNT = 9999;
export const MAX_STAGE_LENGTH = 50;
export const MAX_TITLE_LENGTH = 50;

export interface SalmonSession {
    id: number;
    startedAt: number;
    title: string;
}

export interface SalmonJob {
    id: number;
    sessionId: number;
    createdAt: number;
    goldenEggs: number;
    bossKills: number;
    deaths: number;
    cleared: boolean;
    waveReached: number;
    stage: string;
    weapons: string[]; // 支給されたブキの key（domain/salmon/weapons.ts）。WAVE ごとに変わるので最大 MAX_JOB_WEAPONS 個
    jobKind: SalmonJobKind | null; // 以前の記録・種類を読めなかったバイトは null
}

export interface SalmonTotals {
    jobs: number;
    goldenEggs: number;
    bossKills: number;
    deaths: number;
    clears: number;
    failures: number;
}

export const EMPTY_TOTALS: SalmonTotals = {jobs: 0, goldenEggs: 0, bossKills: 0, deaths: 0, clears: 0, failures: 0};

/** オオモノ 1 種類の数（自分の討伐数で順位を付ける） */
export interface BossCount {
    boss: string; // domain/salmon/bosses.ts の key
    selfKills: number;
    teamKills: number;
    appearances: number;
}

export type NewSalmonJob = Omit<SalmonJob, 'id' | 'sessionId' | 'createdAt'>;

export interface SalmonGrade {
    name: string;
    point: number;
}

/** 記録に入れてよい数か（0〜MAX_COUNT の整数） */
export const isCount = (value: unknown): value is number =>
    typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= MAX_COUNT;

/** POST の本文を検証して記録できる形にする。不正ならエラーメッセージを返す */
export function parseJob(body: unknown): NewSalmonJob | string {
    const {goldenEggs, bossKills, deaths, cleared, waveReached, stage, weapons = [], jobKind = null} = (body ?? {}) as Record<string, unknown>;
    if (!isCount(goldenEggs) || !isCount(bossKills) || !isCount(deaths)) {
        return `goldenEggs, bossKills and deaths must be integers between 0 and ${MAX_COUNT}.`;
    }
    if (typeof cleared !== 'boolean') return 'cleared must be a boolean.';
    // jobKind は後から追加した項目なので省略可（種類がわからない記録は通常の WAVE 数で検証する）
    if (jobKind !== null && !isSalmonJobKind(jobKind)) return 'jobKind must be null or one of regular, bigRun, teamContest.';
    const maxWave = maxWaveFor(jobKind);
    // クリア時は最終 WAVE まで到達しているので省略可。失敗時はどの WAVE で失敗したかが必須
    const wave = cleared && waveReached === undefined ? maxWave : waveReached;
    if (typeof wave !== 'number' || !Number.isInteger(wave) || wave < 1 || wave > maxWave || (cleared && wave !== maxWave)) {
        return `waveReached must be 1-${maxWave} (${maxWave} when cleared).`;
    }
    if (stage !== undefined && typeof stage !== 'string') return 'stage must be a string.';
    // weapons は後から追加した項目なので省略可（ブキを記録しない）。同じブキが2回支給されることもあるので重複は許す
    if (!Array.isArray(weapons) || weapons.length > MAX_JOB_WEAPONS || !weapons.every(isSalmonWeaponKey)) {
        return `weapons must be an array of up to ${MAX_JOB_WEAPONS} known weapon keys.`;
    }
    return {goldenEggs, bossKills, deaths, cleared, waveReached: wave, stage: (stage ?? '').trim().slice(0, MAX_STAGE_LENGTH), weapons, jobKind};
}
