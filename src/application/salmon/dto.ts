// サーモンランの API（/api/salmon・/api/weapon-card など）の応答の型
import {BossCount, SalmonGrade, SalmonJob, SalmonSession, SalmonTotals} from '@/domain/salmon/job';

// ---- ブキ埋めカード ----

export interface ObtainedWeapon {
    key: string;
    at: number; // 最初に埋まった時刻
    source: 'job' | 'manual'; // job: 戦績の記録から（記録を取り消すと外れる）、manual: 手動で埋めた
}

export interface WeaponCard {
    startedAt: number; // カードを始めた時刻。これ以降の記録のブキで埋まる
    total: number;
    obtained: ObtainedWeapon[]; // 埋まった順
}

// ---- 記録と集計（/api/salmon・/api/salmon/sessions） ----

export interface BossRanking {
    lastJob: BossCount[]; // 前回のバイト（詳細を取り込んでいなければ空）
    session: BossCount[]; // セッションの合計
}

export interface SalmonSummary {
    session: SalmonSession | null;
    lastJob: SalmonJob | null;
    totals: SalmonTotals;
    jobs: SalmonJob[]; // 新しい順
    bossRanking: BossRanking; // 自分の討伐数の多い順（0 体は除く）
}

export interface SalmonSessionWithTotals extends SalmonSession {
    totals: SalmonTotals;
}

// ---- 配信の最後に出す振り返り（/api/salmon/review）。味方の名前は含めない ----

/** 振り返りのグラフに出すバイト 1 件（古い順に並べる） */
export interface SalmonReviewJob {
    id: number;
    goldenEggs: number;
    bossKills: number;
    deaths: number;
    cleared: boolean;
    waveReached: number;
    stage: string;
    hazardLevel: number | null; // 取り込んだバイトだけ
}

/** チームの金イクラ納品数のハイスコア 1 件 */
export interface SalmonTeamHighScore {
    jobId: number;
    jobNumber: number; // セッションの何バイト目か（1 から）
    teamGoldenEggs: number;
    hazardLevel: number | null;
    cleared: boolean;
}

export interface SalmonSessionReview {
    session: SalmonSession | null;
    totals: SalmonTotals;
    jobs: SalmonReviewJob[]; // 古い順
    detailedJobs: number; // 詳細を取り込んだバイトの数（下の詳細の集計はこのバイトだけ）
    powerEggs: number; // 自分の赤イクラ
    rescues: number; // 自分が助けた数
    goldenAssists: number;
    jobPoints: number; // 獲得ポイントの合計
    maxHazardLevel: number | null;
    scales: {bronze: number; silver: number; gold: number};
    firstGrade: SalmonGrade | null; // セッションの最初と最後の評価
    lastGrade: SalmonGrade | null;
    waveFailures: number[]; // WAVE ごとに失敗した数（[W1, W2, W3]。バイトチームコンテストがあれば W5 まで）
    kings: {appeared: number; defeated: number}; // オカシラ（EX-WAVE）
    bosses: BossCount[]; // 出現したオオモノすべて（自分の討伐数の多い順）
    bossJobs: number; // オオモノごとの数があるバイトの数（bosses はこのバイトだけの合計。オオモノの欄を読めなかったバイトは入らない）
    bestJobId: number | null; // 金イクラがいちばん多いバイト
    bestBossJobId: number | null; // 自分のオオモノ討伐数がいちばん多いバイト（同数なら先のバイト。0 体だけなら null）
    teamHighScores: SalmonTeamHighScore[]; // チームの金イクラ納品数の多い順（取り込んだバイトだけ。REVIEW_HIGH_SCORE_LIMIT 件まで）
    weapons: {key: string; count: number}[]; // 支給された回数の多い順
    newWeapons: string[]; // このセッション中にブキ埋めカードで埋まったブキ（埋まった順）。今のカードの分だけ（新しいカードを始めると、それより前の分は出ない）
    challenges: {done: number; total: number} | null; // 本日のお題（今のセッションのときだけ）
    clips: number; // このセッション中に作ったクリップ
}

// ---- リザルトの取り込み（/api/salmon/import） ----

/** 取り込みスクリプトが遡るときに使う、記録済みのバイトの日時と今のセッションの開始時刻 */
export interface SalmonRecordedJobs {
    playedAt: string[];
    sessionStartedAt: number | null;
}
