// イカリング3から取り込んだバイトの詳細（手入力の記録には無い）の型・定数・検証。読めなかった項目は null
import {EX_WAVE, SALMON_BOSSES, WaterLevel, isSalmonBossKey, isWaterLevel} from './bosses';
import {BossCount, MAX_COUNT, TEAM_CONTEST_MAX_WAVE, isCount} from './job';
import {MAX_JOB_WEAPONS, isSalmonSpecialKey, isSalmonWeaponKey} from './weapons';

export const MAX_HAZARD_LEVEL = 999; // キケン度（%）
export const MAX_JOB_RATE = 99; // 評価レート
export const MAX_GRADE_NAME_LENGTH = 30;
export const MAX_EVENT_LENGTH = 30;
export const MAX_KING_NAME_LENGTH = 30;
export const MAX_PLAYER_NAME_LENGTH = 30;
export const MAX_PLAYERS = 4;

export interface SalmonWaveDetail {
    wave: number; // 1〜5（バイトチームコンテストは 5 まで）。EX-WAVE は EX_WAVE（6）
    delivered: number | null; // 金イクラの納品数
    quota: number | null; // ノルマ（EX-WAVE には無い）
    waterLevel: WaterLevel | null;
    event: string | null; // 「-」（イベントなし）は空文字
    goldenAppearances: number | null; // 金イクラの出現数
    specialsUsed: number | null; // 使われたスペシャルの数
}

export interface SalmonPlayerDetail {
    position: number; // 0 が自分（プレイヤーの一覧のいちばん上）
    name: string | null; // DB に残すだけで、API・配信画面・ログには出さない
    bossKills: number | null;
    goldenEggs: number | null;
    goldenAssists: number | null;
    powerEggs: number | null;
    rescues: number | null;
    rescued: number | null;
    weapons: string[]; // domain/salmon/weapons.ts の key
    special: string | null; // domain/salmon/weapons.ts の SALMON_SPECIALS の key
}

export interface SalmonJobDetails {
    hazardLevel: number | null; // キケン度（%）
    gradeName: string | null; // 評価（でんせつ など）
    gradePoint: number | null;
    jobPoint: number | null; // 獲得ポイント
    jobScore: number | null; // バイトスコア
    jobRate: number | null; // 評価レート（3.25 など）
    clearBonus: number | null;
    teamGoldenEggs: number | null;
    teamPowerEggs: number | null;
    scaleBronze: number | null;
    scaleSilver: number | null;
    scaleGold: number | null;
    kingName: string | null; // EX-WAVE のオカシラ（出なければ null）
    kingDefeated: boolean | null;
    waves: SalmonWaveDetail[];
    players: SalmonPlayerDetail[];
    bosses: BossCount[];
}

const MAX_BOSS_ROWS = SALMON_BOSSES.length;

const isNullableCount = (value: unknown): value is number | null => value === null || isCount(value);

/** 名前などの文字列。全角をそろえ、制御文字を除いて長さを切り詰める。空なら null */
const toText = (value: unknown, maxLength: number): string | null => {
    if (typeof value !== 'string') return null;
    const text = value.normalize('NFKC').replace(/[\u0000-\u001f\u007f]/g, '').trim();
    return text === '' ? null : Array.from(text).slice(0, maxLength).join('');
};

const isOptionalText = (value: unknown): boolean => value === undefined || value === null || typeof value === 'string';

function parseWave(value: unknown): SalmonWaveDetail | string {
    const {wave, delivered = null, quota = null, waterLevel = null, event = null, goldenAppearances = null, specialsUsed = null} = (value ?? {}) as Record<string, unknown>;
    if (typeof wave !== 'number' || !Number.isInteger(wave) || ((wave < 1 || wave > TEAM_CONTEST_MAX_WAVE) && wave !== EX_WAVE)) {
        return `waves[].wave must be 1-${TEAM_CONTEST_MAX_WAVE} or ${EX_WAVE} (EX-WAVE).`;
    }
    if (![delivered, quota, goldenAppearances, specialsUsed].every(isNullableCount)) {
        return `waves[] counts must be null or integers between 0 and ${MAX_COUNT}.`;
    }
    if (waterLevel !== null && !isWaterLevel(waterLevel)) return 'waves[].waterLevel must be null or a known water level.';
    if (!isOptionalText(event)) return 'waves[].event must be null or a string.';
    return {
        wave,
        delivered: delivered as number | null,
        quota: quota as number | null,
        waterLevel,
        // 「-」（イベントなし）は空文字にそろえる
        event: event === null ? null : (toText(event, MAX_EVENT_LENGTH) ?? '').replace(/^[-‐ー−]$/, ''),
        goldenAppearances: goldenAppearances as number | null,
        specialsUsed: specialsUsed as number | null,
    };
}

function parsePlayer(value: unknown): SalmonPlayerDetail | string {
    const {
        position, name = null, bossKills = null, goldenEggs = null, goldenAssists = null, powerEggs = null, rescues = null, rescued = null,
        weapons = [], special = null,
    } = (value ?? {}) as Record<string, unknown>;
    if (typeof position !== 'number' || !Number.isInteger(position) || position < 0 || position >= MAX_PLAYERS) {
        return `players[].position must be 0-${MAX_PLAYERS - 1}.`;
    }
    if (![bossKills, goldenEggs, goldenAssists, powerEggs, rescues, rescued].every(isNullableCount)) {
        return `players[] counts must be null or integers between 0 and ${MAX_COUNT}.`;
    }
    if (!isOptionalText(name)) return 'players[].name must be null or a string.';
    if (!Array.isArray(weapons) || weapons.length > MAX_JOB_WEAPONS || !weapons.every(isSalmonWeaponKey)) {
        return `players[].weapons must be an array of up to ${MAX_JOB_WEAPONS} known weapon keys.`;
    }
    if (special !== null && !isSalmonSpecialKey(special)) return 'players[].special must be null or a known special key.';
    return {
        position, name: toText(name, MAX_PLAYER_NAME_LENGTH),
        bossKills: bossKills as number | null, goldenEggs: goldenEggs as number | null, goldenAssists: goldenAssists as number | null,
        powerEggs: powerEggs as number | null, rescues: rescues as number | null, rescued: rescued as number | null,
        weapons, special,
    };
}

function parseBoss(value: unknown): BossCount | string {
    const {boss, appearances, teamKills, selfKills} = (value ?? {}) as Record<string, unknown>;
    if (!isSalmonBossKey(boss)) return 'bosses[].boss must be a known boss key.';
    if (!isCount(appearances) || !isCount(teamKills) || !isCount(selfKills)) {
        return `bosses[] counts must be integers between 0 and ${MAX_COUNT}.`;
    }
    if (selfKills > teamKills || teamKills > appearances) return 'bosses[] must satisfy selfKills <= teamKills <= appearances.';
    return {boss, appearances, teamKills, selfKills};
}

/** 配列の各要素を検証する。キー（WAVE の番号など）の重複も不正とする */
function parseList<T>(value: unknown, name: string, max: number, parse: (item: unknown) => T | string, key: (item: T) => unknown): T[] | string {
    if (value === undefined) return [];
    if (!Array.isArray(value) || value.length > max) return `${name} must be an array of up to ${max} items.`;
    const items: T[] = [];
    for (const item of value) {
        const parsed = parse(item);
        if (typeof parsed === 'string') return parsed;
        if (items.some((other) => key(other) === key(parsed))) return `${name} must not contain duplicates.`;
        items.push(parsed);
    }
    return items;
}

/** 取り込みの PATCH のバイトの詳細を検証する。不正ならエラーメッセージ。読めなかった項目は null・省略でよい */
export function parseJobDetails(body: unknown): SalmonJobDetails | string {
    const record = (body ?? {}) as Record<string, unknown>;
    const {
        hazardLevel = null, gradeName = null, gradePoint = null, jobPoint = null, jobScore = null, jobRate = null, clearBonus = null,
        teamGoldenEggs = null, teamPowerEggs = null, scaleBronze = null, scaleSilver = null, scaleGold = null,
        kingName = null, kingDefeated = null,
    } = record;
    if (typeof body !== 'object' || body === null || Array.isArray(body)) return 'details must be an object.';
    if (hazardLevel !== null && (typeof hazardLevel !== 'number' || !Number.isInteger(hazardLevel) || hazardLevel < 0 || hazardLevel > MAX_HAZARD_LEVEL)) {
        return `details.hazardLevel must be null or an integer between 0 and ${MAX_HAZARD_LEVEL}.`;
    }
    if (![gradePoint, jobPoint, jobScore, clearBonus, teamGoldenEggs, teamPowerEggs, scaleBronze, scaleSilver, scaleGold].every(isNullableCount)) {
        return `details counts must be null or integers between 0 and ${MAX_COUNT}.`;
    }
    if (jobRate !== null && (typeof jobRate !== 'number' || !Number.isFinite(jobRate) || jobRate < 0 || jobRate > MAX_JOB_RATE)) {
        return `details.jobRate must be null or a number between 0 and ${MAX_JOB_RATE}.`;
    }
    if (!isOptionalText(gradeName) || !isOptionalText(kingName)) return 'details.gradeName and kingName must be null or strings.';
    if (kingDefeated !== null && typeof kingDefeated !== 'boolean') return 'details.kingDefeated must be null or a boolean.';
    const waves = parseList(record.waves, 'details.waves', TEAM_CONTEST_MAX_WAVE, parseWave, (w) => w.wave);
    if (typeof waves === 'string') return waves;
    const players = parseList(record.players, 'details.players', MAX_PLAYERS, parsePlayer, (p) => p.position);
    if (typeof players === 'string') return players;
    const bosses = parseList(record.bosses, 'details.bosses', MAX_BOSS_ROWS, parseBoss, (b) => b.boss);
    if (typeof bosses === 'string') return bosses;
    return {
        hazardLevel: hazardLevel as number | null,
        gradeName: toText(gradeName, MAX_GRADE_NAME_LENGTH),
        gradePoint: gradePoint as number | null,
        jobPoint: jobPoint as number | null,
        jobScore: jobScore as number | null,
        jobRate: jobRate === null ? null : Math.round((jobRate as number) * 100) / 100,
        clearBonus: clearBonus as number | null,
        teamGoldenEggs: teamGoldenEggs as number | null,
        teamPowerEggs: teamPowerEggs as number | null,
        scaleBronze: scaleBronze as number | null,
        scaleSilver: scaleSilver as number | null,
        scaleGold: scaleGold as number | null,
        kingName: toText(kingName, MAX_KING_NAME_LENGTH),
        kingDefeated: kingDefeated as boolean | null,
        waves: waves.sort((a, b) => a.wave - b.wave),
        players: players.sort((a, b) => a.position - b.position),
        bosses,
    };
}
