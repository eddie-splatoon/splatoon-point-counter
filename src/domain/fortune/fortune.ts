// シャケみくじの型・確率・時間の定数・文の組み立て・設定の検証（クライアントからも使う）
import {sanitizeDisplayName} from '@/domain/joinQueue/rating';
import {SALMON_BOSSES} from '@/domain/salmon/bosses';
import {SalmonScheduleEntry} from '@/domain/salmon/schedule';
import {SALMON_WEAPONS} from '@/domain/salmon/weapons';

import {FORTUNE_MESSAGES} from './messages';

export type FortuneId = keyof typeof FORTUNE_MESSAGES;

export interface FortuneDefinition {
    id: FortuneId;
    label: string;
    /** 読み上げの読み（「吉」を「よし」などと読ませないように、かなで渡す） */
    reading: string;
    /** 出る確率（%）。合計 100 */
    weight: number;
}

/** 運勢（良い順）。中吉がいちばん出やすく、両端に行くほど出にくい */
export const FORTUNES: readonly FortuneDefinition[] = [
    {id: 'daikichi', label: '大吉', reading: 'だいきち', weight: 10},
    {id: 'kichi', label: '吉', reading: 'きち', weight: 17},
    {id: 'chukichi', label: '中吉', reading: 'ちゅうきち', weight: 30},
    {id: 'shokichi', label: '小吉', reading: 'しょうきち', weight: 20},
    {id: 'suekichi', label: '末吉', reading: 'すえきち', weight: 12},
    {id: 'kyo', label: '凶', reading: 'きょう', weight: 8},
    {id: 'daikyo', label: '大凶', reading: 'だいきょう', weight: 3},
];

const FORTUNES_BY_ID = new Map(FORTUNES.map((fortune) => [fortune.id, fortune]));

export const isFortuneId = (value: unknown): value is FortuneId => FORTUNES_BY_ID.has(value as FortuneId);

export const findFortune = (id: FortuneId): FortuneDefinition => FORTUNES_BY_ID.get(id) as FortuneDefinition;

/** 引いた 1 件。startAt（サーバーの時計）から演出を始める */
export interface FortuneDraw {
    id: number;
    userName: string;
    fortune: FortuneId;
    message: string;
    startAt: number;
}

/** オーバーレイ用。draws は、いま出ているものと順番待ち（古い順） */
export interface FortuneData {
    draws: FortuneDraw[];
    soundVolume: number;
    serverTime: number;
}

export interface FortuneSettings {
    enabled: boolean;
    /** 効果音の音量（0〜1）。読み上げの音量とは別 */
    soundVolume: number;
}

/** queued: 引けた / throttled: 同じ人の連投 / busy: 順番待ちがいっぱい / disabled: 設定で無効 */
export type FortuneDrawResult = 'queued' | 'throttled' | 'busy' | 'disabled';

/** 引いてから演出を始めるまで。どのページも 0.5 秒ごとに問い合わせるので、始まる前に全員に届くようにする */
export const FORTUNE_LEAD_MS = 700;
/** みくじ箱を振る時間。この後に運勢を見せる */
export const FORTUNE_SHAKE_MS = 2600;
/** 1 件を出している時間（箱を振る時間を含む）。続けて引かれたら、この間隔で順番に出す */
export const FORTUNE_DISPLAY_MS = 12_000;
/** 同じ人が次に引けるまで */
export const FORTUNE_USER_INTERVAL_MS = 60_000;
/** 順番待ちの上限（いま出ているものは数えない）。超えた分は捨てる */
export const FORTUNE_MAX_WAITING = 5;
/** 文章の長さ（{boss} / {weapon} を置き換えた後）。読み上げの上限（100 文字）に、名前と運勢を足しても収まるように */
export const FORTUNE_MESSAGE_MAX_LENGTH = 50;
/** スクリプトから受け取る値の長さ */
export const FORTUNE_USER_ID_MAX_LENGTH = 100;
export const FORTUNE_USER_NAME_MAX_LENGTH = 200;
export const FORTUNE_MESSAGE_ID_MAX_LENGTH = 100;
// 読み上げる名前の長さ（Twitch 連携スクリプトの挨拶と同じ）
const SPOKEN_NAME_MAX_LENGTH = 20;
// 整えると空になる名前（記号・制御文字だけ）の代わり
const FALLBACK_NAME = 'ゲスト';

export const DEFAULT_FORTUNE_SETTINGS: FortuneSettings = {enabled: true, soundVolume: 0.5};

/** 確率に従って運勢を選ぶ。random は 0 以上 1 未満 */
export function pickFortune(random: () => number = Math.random): FortuneId {
    const total = FORTUNES.reduce((sum, fortune) => sum + fortune.weight, 0);
    let rest = random() * total;
    for (const fortune of FORTUNES) {
        rest -= fortune.weight;
        if (rest < 0) return fortune.id;
    }
    return FORTUNES[FORTUNES.length - 1].id;
}

const pickOne = <T>(items: readonly T[], random: () => number): T => items[Math.min(items.length - 1, Math.floor(random() * items.length))];

// クマサン印のブキは支給されるシフトが限られるので、編成がわからないときは出さない
const COMMON_WEAPON_NAMES = SALMON_WEAPONS.filter((weapon) => weapon.category !== 'クマサン印').map((weapon) => weapon.name);
const WEAPON_NAMES = new Set(SALMON_WEAPONS.map((weapon) => weapon.name));

/**
 * {weapon} に入れるブキの候補。いまのシフトの編成（schedule）のブキ。
 * スケジュールが取れない・すべてランダムの編成（名前が「ランダム」で、ブキの定義に無い）なら、クマサン印を除いたすべてのブキ
 */
export function fortuneWeaponNames(schedule: SalmonScheduleEntry | null): string[] {
    const names = (schedule?.weapons ?? []).map((weapon) => weapon.name).filter((name) => WEAPON_NAMES.has(name));
    return names.length > 0 ? names : COMMON_WEAPON_NAMES;
}

/** 文章の {boss} / {weapon} を、オオモノ・ブキの名前に置き換える。{boss} には、同じ文にもう出ているオオモノを選ばない */
export const fillFortuneMessage = (
    template: string, random: () => number = Math.random, weaponNames: readonly string[] = COMMON_WEAPON_NAMES,
): string =>
    template
        .replace('{boss}', () => pickOne(SALMON_BOSSES.filter((boss) => !template.includes(boss.name)), random).name)
        .replace('{weapon}', () => pickOne(weaponNames, random));

/** 配信画面に出す名前 */
export const fortuneDisplayName = (userName: string): string => sanitizeDisplayName(userName) || FALLBACK_NAME;

// VOICEVOX が読み間違えやすい言葉（上から順に置き換える）。読み上げの文だけに使う
const SPEECH_READINGS: readonly [string, string][] = [
    ['EX-WAVE', 'エクストラウェーブ'],
    ['WAVE', 'ウェーブ'],
];

/**
 * 読み上げる文。名前は、同じ文字が 3 つ以上続くところを 2 つに縮め（「ーーーー…」で長く鳴らす悪用を防ぐ）、20 文字までにする
 * （Twitch 連携スクリプトの speakableName と同じ）
 */
export function fortuneSpeechText({userName, fortune, message}: Pick<FortuneDraw, 'userName' | 'fortune' | 'message'>): string {
    const name = Array.from(userName.replace(/(.)\1{2,}/gu, '$1$1')).slice(0, SPOKEN_NAME_MAX_LENGTH).join('');
    const spoken = SPEECH_READINGS.reduce((text, [word, reading]) => text.replaceAll(word, reading), message);
    return `${name}さんの今日の運勢は、${findFortune(fortune).reading}です。${spoken}`;
}

/** 設定の検証（PUT）。不正なら null */
export function parseFortuneSettings(value: unknown): FortuneSettings | null {
    if (typeof value !== 'object' || value === null) return null;
    const {enabled, soundVolume} = value as Record<string, unknown>;
    if (typeof enabled !== 'boolean') return null;
    if (typeof soundVolume !== 'number' || !Number.isFinite(soundVolume) || soundVolume < 0 || soundVolume > 1) return null;
    return {enabled, soundVolume};
}
