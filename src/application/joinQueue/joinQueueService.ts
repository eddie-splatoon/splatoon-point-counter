// 視聴者参加型の受付の列。列はメモリだけに持ち、受付終了で消す（ディスクに書くのは枠ごとの人数だけ）
import {SalmonJobRepository, SalmonScheduleProvider} from '@/application/salmon/ports';
import {SettingsStore, StateRef} from '@/application/shared/ports';
import {TelopService} from '@/application/telop/telopService';
import {JOIN_DEFAULT_PASSWORD, JOIN_GUIDE_DURATION_MS, normalizeJoinPassword} from '@/domain/joinQueue/guide';
import {
    KnownRating,
    estimateRoomHazard,
    pickStreamerRating,
    ratingOfGrade,
    recommendHazards,
    roundHazard,
} from '@/domain/joinQueue/hazard';
import {JoinAnnouncementKind, formatCancelReply, formatFullReply, formatJoinAnnouncement, formatJoinReply} from '@/domain/joinQueue/messages';
import {JOIN_QUEUE_MAX_ENTRIES, JoinQueueWindowStats, recentJoinStats} from '@/domain/joinQueue/queue';
import {JoinRating, parseJoinRating} from '@/domain/joinQueue/rating';
import {pickCurrentSchedule} from '@/domain/salmon/schedule';
import {sanitizeDisplayName} from '@/domain/shared/text';

import {JoinCommandResult, JoinQueueEntryView, JoinQueuePanelView, JoinQueuePublicView} from './dto';

interface JoinQueueEntry {
    userId: string;
    userName: string;
    // 参加したメッセージ（モデレーターに削除されたら列から外す。書き直したら最後のメッセージ）
    messageId: string;
    rating: JoinRating | null;
    unreadable: boolean;
    joinedAt: number;
    ratedAt: number;
}

export interface JoinQueueState {
    // 受付中か（参加型の時間以外の「!参加」は受け付けない）
    open: boolean;
    entries: JoinQueueEntry[];
    // 「次の人」で呼んだ人
    current: JoinQueueEntry | null;
    // 手元で入力した配信者の評価（取り込んだ記録より優先する。受付終了でも消さない）
    streamerOverride: {rating: JoinRating; ratedAt: number} | null;
    // Twitch 連携スクリプトが EventSub に新しく接続し直した時刻（手元で確認したら null）
    reconnectedAt: number | null;
    // いまの受付の枠の集計用（メモリだけ。受付終了で人数だけを残して消す）
    window: {openedAt: number; joined: Set<string>; calls: Map<string, number>} | null;
    // 合流のしかたの説明を出した時刻（消したら null）と、説明に出す部屋のパスワード（メモリだけ。受付終了でも消さない）
    guideShownAt: number | null;
    password: string;
    revision: number;
}

export const createJoinQueueState = (): JoinQueueState => ({
    open: false, entries: [], current: null, streamerOverride: null, reconnectedAt: null, window: null,
    guideShownAt: null, password: JOIN_DEFAULT_PASSWORD, revision: 0,
});

export interface JoinRequest {
    userId: string;
    userName: string;
    messageId: string;
    args: string;
    // 「!参加」の直後に空白を入れずに続けて書いた（「!参加したい」など）
    attached?: boolean;
}

/** 推定キケン度の計算に使う、列の外の情報（配信者の評価の記録・いまのシフトの開始） */
interface HazardContext {
    recordedStreamer: KnownRating | null;
    shiftStart: number | null;
}

const guideRemainingMs = (s: JoinQueueState, now: number): number | null => {
    if (s.guideShownAt === null) return null;
    const remaining = s.guideShownAt + JOIN_GUIDE_DURATION_MS - now;
    return remaining > 0 ? remaining : null;
};

// 部屋に入る順: いまの人、列の先頭から
const roomOf = (s: JoinQueueState, {recordedStreamer, shiftStart}: HazardContext) =>
    estimateRoomHazard(pickStreamerRating(s.streamerOverride, recordedStreamer), [...(s.current ? [s.current] : []), ...s.entries], shiftStart);

// messageId は手元にも出さない
const toPanelEntry = (e: JoinQueueEntry) => ({
    userId: e.userId, userName: e.userName, rating: e.rating, unreadable: e.unreadable, joinedAt: e.joinedAt, ratedAt: e.ratedAt,
});

export type JoinQueueService = ReturnType<typeof createJoinQueueService>;

export function createJoinQueueService({state: ref, stats, jobs, schedule, telop}: {
    state: StateRef<JoinQueueState>;
    stats: SettingsStore<JoinQueueWindowStats[]>;
    jobs: Pick<SalmonJobRepository, 'findLatestGrade'>;
    schedule: Pick<SalmonScheduleProvider, 'peek'>;
    telop: Pick<TelopService, 'queueChatPost'>;
}) {
    const state = ref.get;
    const changed = () => {
        state().revision += 1;
    };

    /** 「!参加」。1 人 1 枠で、書き直したら評価を上書きする（順番はそのまま）。受付中でなければ何もしない（返信もしない） */
    function join(request: JoinRequest, now = Date.now()): JoinCommandResult {
        const s = state();
        if (!s.open) return {result: 'closed', position: null, reply: null};
        const userName = sanitizeDisplayName(request.userName) || request.userId;
        const {rating, unreadable} = parseJoinRating(request.args);
        // 「!参加したい」「!参加者募集？」のように続けて書いて評価として読めないものは、雑談とみなして受け付けない
        if (request.attached && unreadable) return {result: 'ignored', position: null, reply: null};
        const index = s.entries.findIndex((e) => e.userId === request.userId);
        if (index < 0 && s.entries.length >= JOIN_QUEUE_MAX_ENTRIES) {
            return {result: 'full', position: null, reply: formatFullReply(userName)};
        }
        const entry: JoinQueueEntry = {userId: request.userId, userName, messageId: request.messageId, rating, unreadable, joinedAt: now, ratedAt: now};
        s.window?.joined.add(request.userId);
        if (index < 0) {
            s.entries.push(entry);
        } else {
            s.entries[index] = {...entry, joinedAt: s.entries[index].joinedAt};
        }
        changed();
        const position = (index < 0 ? s.entries.length - 1 : index) + 1;
        return {result: index < 0 ? 'joined' : 'updated', position, reply: formatJoinReply(userName, position, unreadable)};
    }

    /** 「!取消」。列にいなければ何もしない */
    function cancel(userId: string): JoinCommandResult {
        const s = state();
        const entry = s.entries.find((e) => e.userId === userId);
        if (!entry) return {result: 'notFound', position: null, reply: null};
        s.entries = s.entries.filter((e) => e !== entry);
        changed();
        return {result: 'cancelled', position: null, reply: formatCancelReply(entry.userName)};
    }

    /** 先頭の人を呼ぶ（列が空ならいまの人を消す） */
    function callNext(): void {
        const s = state();
        s.current = s.entries.shift() ?? null;
        if (s.current && s.window) s.window.calls.set(s.current.userId, (s.window.calls.get(s.current.userId) ?? 0) + 1);
        changed();
    }

    /** 配信者・チャットのモデレーション（BAN・タイムアウト）で列（といまの人）から外す。いなければ false */
    function remove(userId: string): boolean {
        const s = state();
        const before = s.entries.length;
        s.entries = s.entries.filter((e) => e.userId !== userId);
        const wasCurrent = s.current?.userId === userId;
        if (wasCurrent) s.current = null;
        if (s.entries.length === before && !wasCurrent) return false;
        changed();
        return true;
    }

    /** 削除されたメッセージで並んだ人を列（といまの人）から外す（チャットのメッセージの削除）。いなければ false */
    function removeByMessage(messageId: string): boolean {
        const s = state();
        const target = [...s.entries, ...(s.current ? [s.current] : [])].find((e) => e.messageId === messageId);
        return target ? remove(target.userId) : false;
    }

    /** 受付開始 */
    function open(now = Date.now()): void {
        const s = state();
        if (!s.open) {
            s.window = {openedAt: now, joined: new Set(), calls: new Map()};
            // 前の枠の再接続の警告は、新しい枠には当てはまらない
            s.reconnectedAt = null;
        }
        s.open = true;
        changed();
    }

    /** 受付終了（ボタン・配信の終了）。列といまの人を消し、受付の枠の人数だけを残す（だれも並ばなかった枠も残す） */
    function close(now = Date.now()): void {
        const s = state();
        const window = s.window;
        // 列は先に消す（集計を保存できなくても受付は終わらせる）
        s.window = null;
        s.open = false;
        s.entries = [];
        s.current = null;
        changed();
        if (!window) return;
        const counts = [...window.calls.values()];
        const closed: JoinQueueWindowStats = {
            openedAt: window.openedAt, closedAt: now, joined: window.joined.size, called: counts.length, repeated: counts.filter((n) => n >= 2).length,
        };
        try {
            // 期間を過ぎたものは消す
            stats.save([...recentJoinStats(stats.load(), now), closed]);
        } catch (error) {
            console.error('Failed to save the join queue stats:', error);
        }
    }

    /** 直近 JOIN_STATS_DAYS 日の集計（新しい順） */
    const getStats = (now = Date.now()): JoinQueueWindowStats[] =>
        recentJoinStats(stats.load(), now).sort((a, b) => b.closedAt - a.closedAt);

    /** Twitch 連携スクリプトが EventSub に新しく接続し直した（null で手元の表示を消す） */
    function setReconnectedAt(at: number | null): void {
        state().reconnectedAt = at;
        changed();
    }

    /** 手元で配信者の評価を入れる（null なら取り込んだ記録に戻す）。読めなければ false */
    function setStreamerRating(args: string | null, now = Date.now()): boolean {
        const s = state();
        if (args === null) {
            s.streamerOverride = null;
        } else {
            const {rating} = parseJoinRating(args);
            if (!rating) return false;
            s.streamerOverride = {rating, ratedAt: now};
        }
        changed();
        return true;
    }

    /** 合流のしかたの説明を出す・消す。出し直すと表示時間は最初から */
    function showGuide(show: boolean, now = Date.now()): void {
        state().guideShownAt = show ? now : null;
        changed();
    }

    /** 説明に出す部屋のパスワードを変える。数字でなければ false */
    function setPassword(value: string): boolean {
        const password = normalizeJoinPassword(value);
        if (password === null) return false;
        state().password = password;
        changed();
        return true;
    }

    /**
     * 取り込んだ最新の記録の評価と、いまのシフトの開始。スケジュールは待たずにキャッシュを使い（配信画面のポーリングを止めない）、
     * 取れていなければシフトの区切りはわからない（古い扱いにしない）
     */
    function loadHazardContext(now: number): HazardContext {
        const current = schedule.peek();
        // 評価が戻るのはいつものバイトのシフトの区切り
        const shift = current ? pickCurrentSchedule(current.entries.filter((e) => e.kind === 'regular'), now) : null;
        const grade = jobs.findLatestGrade();
        return {recordedStreamer: grade && ratingOfGrade(grade), shiftStart: shift?.startTime ?? null};
    }

    /** 配信画面用（番号・表示名だけ。評価は出さない） */
    function getPublicView(now = Date.now()): JoinQueuePublicView {
        const s = state();
        const room = roomOf(s, loadHazardContext(now));
        return {
            open: s.open,
            current: s.current?.userName ?? null,
            entries: s.entries.map((e, i) => ({position: i + 1, userName: e.userName})),
            hazard: room.estimate === null ? null : {value: roundHazard(room.estimate, 10), unknown: room.unknown, wild: room.wild},
            guide: guideRemainingMs(s, now) === null ? null : {password: s.password},
            revision: s.revision,
        };
    }

    /** 配信者の手元用（評価・注記つき） */
    function getPanelView(now = Date.now()): JoinQueuePanelView {
        const s = state();
        const context = loadHazardContext(now);
        const room = roomOf(s, context);
        return {
            open: s.open,
            current: s.current ? toPanelEntry(s.current) : null,
            entries: s.entries.map((e, i): JoinQueueEntryView => ({position: i + 1, ...toPanelEntry(e)})),
            streamer: pickStreamerRating(s.streamerOverride, context.recordedStreamer),
            room,
            shiftStart: context.shiftStart,
            recommended: recommendHazards(room),
            reconnectedAt: s.reconnectedAt,
            history: getStats(now),
            guideRemainingMs: guideRemainingMs(s, now),
            password: s.password,
            revision: s.revision,
        };
    }

    /**
     * 通常のバイトへの合流・プライベートバイトのお知らせを、テロップのコメントと同じ書き込み待ちに入れる
     * （チャットに書き込んで読み上げる。書き込めなければ読み上げだけ）
     */
    function announce(kind: JoinAnnouncementKind): JoinQueuePanelView {
        const view = getPanelView();
        telop.queueChatPost(formatJoinAnnouncement(kind, view.recommended?.normal ?? null), true);
        return view;
    }

    return {
        join, cancel, callNext, remove, removeByMessage, open, close, getStats, setReconnectedAt, setStreamerRating, showGuide, setPassword,
        getPublicView, getPanelView, announce,
    };
}
