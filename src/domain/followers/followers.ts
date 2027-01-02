// Twitch / TikTok の連携スクリプトから受け取るフォロワー数と目標。フォロワーの名前・ID は受け取らない

export interface TwitchGoal {
    current: number;
    target: number;
}

export interface TwitchFollowers {
    followerTotal: number;
    goal: TwitchGoal | null; // Twitch のクリエイターゴール（フォロワー型）。未設定なら null
    lastFollowAt: number | null; // 最後にフォローを受信した時刻
}

export type TikTokFollowers = Omit<TwitchFollowers, 'goal'>;

const isNonNegativeInteger = (value: unknown): value is number =>
    typeof value === 'number' && Number.isInteger(value) && value >= 0;

const isValidGoal = (goal: unknown): goal is TwitchGoal | null => {
    if (goal === null) return true;
    if (typeof goal !== 'object') return false;
    const {current, target} = goal as {current?: unknown; target?: unknown};
    return isNonNegativeInteger(current) && isNonNegativeInteger(target) && target > 0;
};

/** POST /api/twitch の本文を検証する。不正ならエラーメッセージを返す */
export function parseTwitchFollowers(body: unknown): TwitchFollowers | string {
    const {followerTotal, goal, lastFollowAt} = (body ?? {}) as Record<string, unknown>;
    if (!isNonNegativeInteger(followerTotal)) return 'followerTotal must be a non-negative integer.';
    if (!isValidGoal(goal)) return 'goal must be null or {current, target} with target > 0.';
    if (lastFollowAt !== null && !isNonNegativeInteger(lastFollowAt)) return 'lastFollowAt must be null or a timestamp.';
    return {followerTotal, goal: goal === null ? null : {current: goal.current, target: goal.target}, lastFollowAt};
}

/** POST /api/tiktok の本文を検証する。不正ならエラーメッセージを返す */
export function parseTikTokFollowers(body: unknown): TikTokFollowers | string {
    const {followerTotal, lastFollowAt} = (body ?? {}) as Record<string, unknown>;
    if (!isNonNegativeInteger(followerTotal)) return 'followerTotal must be a non-negative integer.';
    if (lastFollowAt !== null && !isNonNegativeInteger(lastFollowAt)) return 'lastFollowAt must be null or a timestamp.';
    return {followerTotal, lastFollowAt};
}
