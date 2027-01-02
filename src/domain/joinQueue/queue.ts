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
