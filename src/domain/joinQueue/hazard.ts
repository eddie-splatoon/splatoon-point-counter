// 部屋の推定キケン度
import {parsePlayedAt} from '@/domain/salmon/playedAt';

import {JOIN_TIER_NAMES, JoinRating, LEGEND_MAX_POINTS, LEGEND_TIER} from './rating';

// 部屋の人数（配信者 + 参加者 3 人）
export const ROOM_SIZE = 4;
// キケン度の上限（MAX）
export const MAX_HAZARD = 333;
// 評価値が無い（称号だけ）ときの近似。たつじん以下は tier の中央、でんせつは仮の値（仕様では要調整）
const APPROX_POINTS = 50;
const APPROX_LEGEND_POINTS = 400;

/**
 * 累計評価値（0〜1799）。tier 0〜7 は tier*100 + 評価値、でんせつは 800 + 評価値。
 * 評価値が無ければ近似する
 */
export function ratingAxis(rating: JoinRating): number {
    if (rating.tier >= LEGEND_TIER) return 800 + (rating.points ?? APPROX_LEGEND_POINTS);
    return rating.tier * 100 + (rating.points ?? APPROX_POINTS);
}

/** 推定キケン度(%) = 累計評価値 ÷ 5、上限 333%（攻略 Wiki の解析値。公式は公表していない） */
export const hazardOfAxis = (axis: number): number => Math.min(MAX_HAZARD, axis / 5);

/** キケン度に相当する評価（230% → でんせつ 350、88% → たつじん 40）。hazardOfAxis の逆 */
export function ratingOfHazard(hazard: number): JoinRating {
    const axis = Math.max(0, Math.round(hazard * 5));
    if (axis >= 800) return {tier: LEGEND_TIER, points: Math.min(LEGEND_MAX_POINTS, axis - 800), note: null};
    return {tier: Math.floor(axis / 100), points: axis % 100, note: null};
}

/** キケン度を step% ごとに丸める（333% は MAX なので丸めない。丸めて 333% を超えるときも 333%） */
export function roundHazard(value: number, step: number): number {
    if (value >= MAX_HAZARD) return MAX_HAZARD;
    return Math.min(MAX_HAZARD, Math.round(value / step) * step);
}

/** 計算に使う人。ratedAt は評価を申告（記録）した時刻（わからなければ null） */
export interface RatedPerson {
    rating: JoinRating | null;
    ratedAt: number | null;
}

export interface RoomHazard {
    // 推定キケン度（丸める前）。評価がわかる人が 1 人もいなければ null
    estimate: number | null;
    // 計算に使った人数（配信者を含む）
    counted: number;
    // 評価が不明で計算から外した人数（配信者を含む）
    unknown: number;
    // 部屋に足りない人数（野良。計算には含まない）
    wild: number;
    // 計算に使った評価のうち、いまのシフトより前に申告したもの（シフトが替わると評価が「称号 40」に戻る）
    stale: number;
    // 計算に使った人のうち、いちばん低い人のキケン度（練習のおすすめ）
    lowest: number | null;
    // 配信者より低い称号の参加者の人数（通常のバイトに合流すると、評価が上がるのはいちばん低い称号の人だけ）
    lowerTier: number;
}

/**
 * 配信者と参加者（先頭から、配信者と合わせて 4 人まで）から部屋の推定キケン度を出す。
 * 評価が不明の人は外し、4 人に足りない分（野良）は含まない。shiftStart はいまのシフトの開始（わからなければ null）
 */
export function estimateRoomHazard(streamer: RatedPerson | null, participants: RatedPerson[], shiftStart: number | null): RoomHazard {
    const members = participants.slice(0, ROOM_SIZE - 1);
    const people = [streamer ?? {rating: null, ratedAt: null}, ...members];
    const known = people.filter((p): p is RatedPerson & {rating: JoinRating} => p.rating !== null);
    const hazards = known.map((p) => hazardOfAxis(ratingAxis(p.rating)));
    const streamerTier = streamer?.rating?.tier;
    return {
        estimate: known.length === 0 ? null : hazardOfAxis(known.reduce((sum, p) => sum + ratingAxis(p.rating), 0) / known.length),
        counted: known.length,
        unknown: people.length - known.length,
        wild: ROOM_SIZE - people.length,
        stale: known.filter((p) => isStaleRating(p.ratedAt, shiftStart)).length,
        lowest: hazards.length === 0 ? null : Math.min(...hazards),
        lowerTier: streamerTier === undefined ? 0 : members.filter((p) => p.rating !== null && p.rating.tier < streamerTier).length,
    };
}

/** 手元に出すおすすめのキケン度（5% ごと）。練習: いちばん低い人、通常: 推定値、腕試し: 333% */
export function recommendHazards(room: RoomHazard): {practice: number; normal: number; challenge: number} | null {
    if (room.estimate === null || room.lowest === null) return null;
    return {practice: roundHazard(room.lowest, 5), normal: roundHazard(room.estimate, 5), challenge: MAX_HAZARD};
}

/** シフトが替わる前に申告した評価か（シフトが替わると評価は「称号 40」に戻る） */
export const isStaleRating = (ratedAt: number | null, shiftStart: number | null): boolean =>
    ratedAt !== null && shiftStart !== null && ratedAt < shiftStart;

/** 配信画面に出す推定キケン度（10% ごとに丸めた値と人数だけ。誰の評価かは出さない） */
export interface JoinQueuePublicHazard {
    value: number;
    unknown: number;
    wild: number;
}

/** 評価がわかっている人 */
export interface KnownRating extends RatedPerson {
    rating: JoinRating;
}

/** 配信者の評価。record は取り込んだ最新の記録から、manual は手元で入力したもの */
export interface StreamerRating extends KnownRating {
    source: 'record' | 'manual';
}

/** 取り込んだバイトの評価（称号の名前・評価値・イカリング3の日時） */
export interface RecordedGrade {
    gradeName: string;
    gradePoint: number | null;
    playedAt: string | null;
}

/** 取り込んだバイトの評価を読む。知らない称号なら null */
export function ratingOfGrade({gradeName, gradePoint, playedAt}: RecordedGrade): KnownRating | null {
    const tier = (JOIN_TIER_NAMES as readonly string[]).indexOf(gradeName);
    if (tier < 0) return null;
    return {rating: {tier, points: gradePoint, note: null}, ratedAt: playedAt === null ? null : parsePlayedAt(playedAt)};
}

/** 配信者の評価に使うもの。手で入れたものを優先し、そのあとに新しいバイトを取り込んだら記録のほうを使う */
export function pickStreamerRating(manual: {rating: JoinRating; ratedAt: number} | null, recorded: KnownRating | null): StreamerRating | null {
    const recordIsNewer = recorded !== null && recorded.ratedAt !== null && manual !== null && recorded.ratedAt > manual.ratedAt;
    if (manual && !recordIsNewer) return {...manual, source: 'manual'};
    return recorded ? {...recorded, source: 'record'} : null;
}
