// 受付の列の上限と集計

// 受付の列の人数の上限
export const JOIN_QUEUE_MAX_ENTRIES = 20;

/**
 * 受付の枠（受付開始〜終了）ごとの集計。残すのは人数だけ（誰が来たかは残さない）。配信者が 4 週間で振り返るのに使う
 * - joined: 並んだ人数 / called: 「次の人」で呼んだ人数 / repeated: 2 回以上呼んだ人数
 */
export interface JoinQueueWindowStats {
    openedAt: number;
    closedAt: number;
    joined: number;
    called: number;
    repeated: number;
}

// 手元に出す集計の期間
export const JOIN_STATS_DAYS = 28;
const DAY_MS = 24 * 60 * 60_000;

/** 保存済みの集計を読む（形の違うものは捨てる） */
export function parseStoredJoinStats(stored: unknown): JoinQueueWindowStats[] {
    if (!Array.isArray(stored)) return [];
    return stored.filter((w): w is JoinQueueWindowStats =>
        typeof w === 'object' && w !== null && ['openedAt', 'closedAt', 'joined', 'called', 'repeated'].every((k) => typeof w[k] === 'number'));
}

/** 期間（JOIN_STATS_DAYS 日）を過ぎていない集計 */
export const recentJoinStats = (stats: JoinQueueWindowStats[], now: number): JoinQueueWindowStats[] =>
    stats.filter((w) => w.closedAt >= now - JOIN_STATS_DAYS * DAY_MS);
