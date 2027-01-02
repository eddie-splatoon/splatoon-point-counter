// サーモンランの記録（バイトとその詳細・セッション）の型と定数
import {WaterLevel} from './bosses';
import {SalmonScheduleKind} from './schedule';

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

/** オオモノ 1 種類の数（自分の討伐数で順位を付ける） */
export interface BossCount {
    boss: string; // domain/salmon/bosses.ts の key
    selfKills: number;
    teamKills: number;
    appearances: number;
}

export type NewSalmonJob = Omit<SalmonJob, 'id' | 'sessionId' | 'createdAt'>;

// ---- イカリング3から取り込んだバイトの詳細（手入力の記録には無い）。読めなかった項目は null ----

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

export interface SalmonGrade {
    name: string;
    point: number;
}
