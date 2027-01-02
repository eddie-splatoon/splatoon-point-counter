// 視聴者参加の受付の API（/api/join-queue）の応答の型
import {JoinQueuePublicHazard, RoomHazard, StreamerRating} from '@/domain/joinQueue/hazard';
import {JoinQueueWindowStats} from '@/domain/joinQueue/queue';
import {JoinRating} from '@/domain/joinQueue/rating';

/** 配信画面用（番号・表示名だけ。評価は出さない） */
export interface JoinQueuePublicView {
    open: boolean;
    current: string | null;
    entries: {position: number; userName: string}[];
    // 部屋の推定キケン度。評価がわかる人がいなければ null
    hazard: JoinQueuePublicHazard | null;
    // 合流のしかたの説明。出している間だけ（パスワードは配信画面に出す値）
    guide: {password: string} | null;
    revision: number;
}

export interface JoinQueueEntryView {
    position: number;
    userId: string;
    userName: string;
    rating: JoinRating | null;
    unreadable: boolean;
    joinedAt: number;
    // 評価を申告した時刻（書き直すと変わる）
    ratedAt: number;
}

/** 配信者の手元用（評価・注記つき） */
export interface JoinQueuePanelView {
    open: boolean;
    current: Omit<JoinQueueEntryView, 'position'> | null;
    entries: JoinQueueEntryView[];
    streamer: StreamerRating | null;
    room: RoomHazard;
    // いまのシフトの開始（これより前に申告した評価は古い。スケジュールが取れなければ null）
    shiftStart: number | null;
    recommended: {practice: number; normal: number; challenge: number} | null;
    // Twitch 連携スクリプトが EventSub に新しく接続し直した時刻（切れていた間の !参加 は届いていない可能性がある）。確認したら null
    reconnectedAt: number | null;
    // 直近 JOIN_STATS_DAYS 日の受付の枠の集計（新しい順）
    history: JoinQueueWindowStats[];
    // 合流のしかたの説明を出している残りの時間（出していなければ null）と、説明に出すパスワード
    guideRemainingMs: number | null;
    password: string;
    revision: number;
}

/** 参加・取消の結果。reply は返信の文面（返さないときは null） */
export interface JoinCommandResult {
    result: 'joined' | 'updated' | 'cancelled' | 'notFound' | 'full' | 'closed' | 'ignored';
    position: number | null;
    reply: string | null;
}
