// 画面スタンプ。設定と配信ごとの集計は保存し、いま出ているスタンプと間隔の判定・数えるための user_id はメモリだけに持つ
import {SettingsStore, StateRef} from '@/application/shared/ports';
import {
    currentScreenStampStats,
    matchScreenStamp,
    SCREEN_STAMP_GLOBAL_INTERVAL_MS,
    SCREEN_STAMP_SAME_INTERVAL_MS,
    ScreenStampSettings,
    ScreenStampShown,
    ScreenStampWindowStats,
} from '@/domain/screenStamp/screenStamp';

import {ScreenStampChatResult, ScreenStampData} from './dto';

export interface ScreenStampStore {
    current: ScreenStampShown | null;
    lastShownAt: Map<string, number>;
    lastAnyAt: number;
    /** 今の配信の枠を始めた時刻（最初にスタンプを出したとき）。無ければ null */
    windowStartedAt: number | null;
    /** 今の配信の枠で出した人（スタンプの id ごと。人数を数えるだけでディスクには書かない） */
    users: Map<string, Set<string>>;
}

export const createScreenStampStore = (): ScreenStampStore =>
    ({current: null, lastShownAt: new Map(), lastAnyAt: -Infinity, windowStartedAt: null, users: new Map()});

export type ScreenStampService = ReturnType<typeof createScreenStampService>;

export function createScreenStampService({store: ref, settings, stats}: {
    store: StateRef<ScreenStampStore>;
    settings: SettingsStore<ScreenStampSettings>;
    stats: SettingsStore<ScreenStampWindowStats[]>;
}) {
    const store = ref.get;

    const getData = (now = Date.now()): ScreenStampData => ({current: store().current, serverTime: now});

    /** 直近 SCREEN_STAMP_STATS_DAYS 日の配信ごとの集計（新しい順） */
    const getStats = (now = Date.now()): ScreenStampWindowStats[] =>
        currentScreenStampStats(stats.load(), now).sort((a, b) => b.startedAt - a.startedAt);

    /** 集計を保存する。失敗してもスタンプ・配信の終了の処理は続ける */
    function saveStats(value: ScreenStampWindowStats[]): void {
        try {
            stats.save(value);
        } catch (error) {
            console.error('Failed to save the screen stamp stats:', error);
        }
    }

    /** 出したスタンプを今の配信の枠に数えて保存する */
    function countShown(stampId: string, label: string, userId: string, now: number): void {
        const s = store();
        const windows = currentScreenStampStats(stats.load(), now);
        // サーバーを再起動したあとも、閉じていない枠があればそこに数え続ける（人数は再起動の後に出した人だけ数え直す）
        let window = windows.find((w) => w.endedAt === null && (s.windowStartedAt === null || w.startedAt === s.windowStartedAt));
        if (!window) {
            window = {startedAt: now, endedAt: null, lastShownAt: now, stamps: []};
            windows.push(window);
        }
        // 新しい枠になったら、人数は数え直す
        if (s.windowStartedAt !== window.startedAt) s.users = new Map();
        s.windowStartedAt = window.startedAt;
        window.lastShownAt = now;
        const users = s.users.get(stampId) ?? new Set<string>();
        users.add(userId);
        s.users.set(stampId, users);
        const entry = window.stamps.find((e) => e.id === stampId);
        if (entry) {
            entry.shown += 1;
            entry.label = label;
            entry.users = Math.max(entry.users, users.size);
        } else {
            window.stamps.push({id: stampId, label, shown: 1, users: users.size});
        }
        saveStats(windows);
    }

    /**
     * チャットのメッセージ（Twitch 連携スクリプトから。text はスタンプを除いた文字、emotes はフォロワースタンプなどの名前）。
     * 設定のフォロワースタンプを含むか、メッセージ全体が辞書の言葉なら出す。
     * 同じスタンプは SCREEN_STAMP_SAME_INTERVAL_MS、どのスタンプも SCREEN_STAMP_GLOBAL_INTERVAL_MS は出さない（制限中のものは捨てる）
     */
    function receiveChat(userId: string, text: string, emotes: string[] = [], now = Date.now()): {result: ScreenStampChatResult; stampId: string | null} {
        const {enabled, stamps} = settings.load();
        if (!enabled) return {result: 'disabled', stampId: null};
        const stamp = matchScreenStamp(text, stamps, emotes);
        if (!stamp) return {result: 'none', stampId: null};
        const s = store();
        const last = s.lastShownAt.get(stamp.id);
        if (now - s.lastAnyAt < SCREEN_STAMP_GLOBAL_INTERVAL_MS || (last !== undefined && now - last < SCREEN_STAMP_SAME_INTERVAL_MS)) {
            return {result: 'throttled', stampId: stamp.id};
        }
        s.lastAnyAt = now;
        s.lastShownAt.set(stamp.id, now);
        s.current = {id: (s.current?.id ?? 0) + 1, stampId: stamp.id, label: stamp.label, imageUrl: stamp.imageUrl, timestamp: now};
        countShown(stamp.id, stamp.label, userId, now);
        return {result: 'shown', stampId: stamp.id};
    }

    /** 配信の終了。今の配信の枠を閉じる（次に出したスタンプから新しい枠にする） */
    function endWindow(now = Date.now()): void {
        const s = store();
        s.windowStartedAt = null;
        s.users = new Map();
        const windows = currentScreenStampStats(stats.load(), now);
        if (!windows.some((w) => w.endedAt === null)) return;
        saveStats(windows.map((w) => (w.endedAt === null ? {...w, endedAt: now} : w)));
    }

    return {getData, getSettings: settings.load, saveSettings: settings.save, getStats, receiveChat, endWindow};
}
