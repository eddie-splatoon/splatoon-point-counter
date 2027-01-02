// サイドパネル（配信画面右側）の設定の型・定数・検証

// 下段スロットに表示できるもの（並び順は、縦に並べるときの上からの順と、自動ローテーションの順）
export const SIDE_PANEL_SLOTS = ['schedule', 'salmon', 'bossRanking', 'weaponCard', 'challenges', 'burndown'] as const;

export type SidePanelSlot = typeof SIDE_PANEL_SLOTS[number];

// 下段の残りの高さいっぱいを使うスロット。固定枠に入れるときは単独でしか表示できない（ローテーション枠なら固定枠の下に表示できる）
export const FULL_HEIGHT_SLOTS: readonly SidePanelSlot[] = ['burndown'];

export const SIDE_PANEL_SLOT_LABELS: Record<SidePanelSlot, string> = {
    schedule: 'スケジュール',
    salmon: '本日の戦績',
    bossRanking: 'オオモノ討伐TOP3',
    weaponCard: 'ブキ埋め',
    challenges: '本日のお題',
    burndown: 'バーンダウン',
};

export const MIN_ROTATE_SECONDS = 5;
export const MAX_ROTATE_SECONDS = 600;
export const MAX_FOLLOWER_GOAL = 1_000_000;
export const MAX_CHALLENGES = 8;
export const MAX_CHALLENGE_LENGTH = 40; // 改行を除いた文字数
export const MAX_CHALLENGE_LINES = 3;

export interface Challenge {
    id: number;
    text: string;
    done: boolean;
}

export interface SidePanelSettings {
    fixedSlots: SidePanelSlot[]; // 固定枠: 上から順に常に表示するスロット
    rotationSlots: SidePanelSlot[]; // ローテーション枠: 固定枠の下で rotateSeconds ごとに1つずつ切り替えるスロット
    rotateSeconds: number;
    followerGoal: number | null; // 手入力のフォロワー目標。Twitch のフォロワー目標が無いときに使う
    tiktokFollowerGoal: number | null; // 手入力の TikTok のフォロワー目標。null なら次の FOLLOWER_MILESTONE_STEP 人きざみ
    challenges: Challenge[]; // 本日のお題（表示順）
}

export const getDefaultSidePanelSettings = (): SidePanelSettings => ({
    fixedSlots: ['salmon'],
    rotationSlots: [],
    rotateSeconds: 30,
    followerGoal: null,
    tiktokFollowerGoal: null,
    challenges: [],
});

const isSlot = (value: unknown): value is SidePanelSlot =>
    typeof value === 'string' && (SIDE_PANEL_SLOTS as readonly string[]).includes(value);

/**
 * 固定枠とローテーション枠。新しい形式（fixedSlots / rotationSlots）が無ければ、以前の保存形式から作る
 * - visibleSlots（さらに前は activeSlot）と autoRotate: ON ならローテーション枠だけ（enabledSlots）、OFF なら固定枠だけ
 */
function readSlotFields(body: Record<string, unknown>): {fixed: unknown; rotation: unknown} {
    const {fixedSlots, rotationSlots, visibleSlots, activeSlot, autoRotate, enabledSlots} = body;
    if (fixedSlots !== undefined || rotationSlots !== undefined) return {fixed: fixedSlots ?? [], rotation: rotationSlots ?? []};
    const legacyVisible = visibleSlots ?? (isSlot(activeSlot) ? [activeSlot] : undefined);
    return autoRotate === true ? {fixed: [], rotation: enabledSlots} : {fixed: legacyVisible, rotation: []};
}

const toSlots = (value: unknown): SidePanelSlot[] | null =>
    // 表示順は SIDE_PANEL_SLOTS の順にそろえ、重複を除く
    Array.isArray(value) && value.every(isSlot) ? SIDE_PANEL_SLOTS.filter((slot) => value.includes(slot)) : null;

const isFollowerGoal = (value: unknown): value is number | null =>
    value === null || (typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= MAX_FOLLOWER_GOAL);

/** 設定を検証する。不正ならエラーメッセージを返す */
export function parseSidePanelSettings(body: unknown): SidePanelSettings | string {
    const record = (body ?? {}) as Record<string, unknown>;
    const {rotateSeconds, followerGoal = null, tiktokFollowerGoal = null, challenges = []} = record;
    const {fixed: rawFixed, rotation: rawRotation} = readSlotFields(record);
    const fixedSlots = toSlots(rawFixed);
    const rotationSlots = toSlots(rawRotation);
    if (!fixedSlots || !rotationSlots) return `fixedSlots and rotationSlots must be arrays of ${SIDE_PANEL_SLOTS.join(', ')}.`;
    if (fixedSlots.length + rotationSlots.length === 0) return 'At least one slot must be shown.';
    if (fixedSlots.some((slot) => rotationSlots.includes(slot))) return 'A slot cannot be both fixed and rotated.';
    if (fixedSlots.some((slot) => FULL_HEIGHT_SLOTS.includes(slot)) && fixedSlots.length + rotationSlots.length > 1) {
        return `A fixed ${FULL_HEIGHT_SLOTS.join(', ')} cannot be shown together with other slots.`;
    }
    if (typeof rotateSeconds !== 'number' || !Number.isInteger(rotateSeconds) || rotateSeconds < MIN_ROTATE_SECONDS || rotateSeconds > MAX_ROTATE_SECONDS) {
        return `rotateSeconds must be an integer between ${MIN_ROTATE_SECONDS} and ${MAX_ROTATE_SECONDS}.`;
    }
    // followerGoal と tiktokFollowerGoal は後から追加した項目なので、保存済みの設定に無ければ未設定（null）とみなす
    if (!isFollowerGoal(followerGoal)) return `followerGoal must be null or an integer between 1 and ${MAX_FOLLOWER_GOAL}.`;
    if (!isFollowerGoal(tiktokFollowerGoal)) return `tiktokFollowerGoal must be null or an integer between 1 and ${MAX_FOLLOWER_GOAL}.`;
    // challenges も後から追加した項目なので、保存済みの設定に無ければお題なしとみなす
    const parsedChallenges = parseChallenges(challenges);
    if (typeof parsedChallenges === 'string') return parsedChallenges;
    return {fixedSlots, rotationSlots, rotateSeconds, followerGoal, tiktokFollowerGoal, challenges: parsedChallenges};
}

/** 保存値から設定を作る。未保存（null）、または保存後にスロットが無くなるなどして不正なら既定値 */
export function parseStoredSidePanelSettings(stored: unknown): SidePanelSettings {
    const saved = parseSidePanelSettings(stored);
    return typeof saved === 'string' ? getDefaultSidePanelSettings() : saved;
}

/**
 * お題の文字列を整える。改行は配信者が折り返したい位置として残し、各行の前後の空白と空行は除く。
 * 空、または行数・文字数（改行を除く）が上限を超えるなら null
 */
export function normalizeChallengeText(text: string): string | null {
    const lines = text.replace(/\r\n?/g, '\n').split('\n').map((line) => line.trim()).filter((line) => line !== '');
    const length = lines.join('').length;
    if (lines.length === 0 || lines.length > MAX_CHALLENGE_LINES || length > MAX_CHALLENGE_LENGTH) return null;
    return lines.join('\n');
}

function parseChallenges(value: unknown): Challenge[] | string {
    const invalid = `challenges must be an array of up to ${MAX_CHALLENGES} {id, text, done} with unique ids and text of 1-${MAX_CHALLENGE_LENGTH} characters in up to ${MAX_CHALLENGE_LINES} lines.`;
    if (!Array.isArray(value) || value.length > MAX_CHALLENGES) return invalid;
    const challenges: Challenge[] = [];
    for (const item of value) {
        const {id, text, done} = (item ?? {}) as Record<string, unknown>;
        if (typeof id !== 'number' || !Number.isInteger(id) || id < 1 || typeof done !== 'boolean' || typeof text !== 'string') return invalid;
        const normalized = normalizeChallengeText(text);
        if (normalized === null || challenges.some((c) => c.id === id)) return invalid;
        challenges.push({id, text: normalized, done});
    }
    return challenges;
}
