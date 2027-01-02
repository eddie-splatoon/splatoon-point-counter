// シャケみくじの抽選と順番待ち。設定だけを保存し、引いた人の名前・user_id はメモリだけに持つ
import {SalmonScheduleProvider} from '@/application/salmon/ports';
import {SettingsStore, StateRef} from '@/application/shared/ports';
import {SpeechService} from '@/application/speech/speechService';
import {
    fillFortuneMessage,
    FORTUNE_DISPLAY_MS,
    FORTUNE_LEAD_MS,
    FORTUNE_MAX_WAITING,
    FORTUNE_USER_INTERVAL_MS,
    fortuneDisplayName,
    FortuneDraw,
    FortuneId,
    FortuneSettings,
    fortuneSpeechText,
    fortuneWeaponNames,
    pickFortune,
} from '@/domain/fortune/fortune';
import {FORTUNE_MESSAGES} from '@/domain/fortune/messages';
import {pickCurrentSchedule} from '@/domain/salmon/schedule';

import {FortuneData, FortuneDrawResult} from './dto';

// 設定の画面の「試しに引く」で出す名前
const TEST_NAME = 'テスト';

/** 引いた人。messageId は引いたコメントの ID（コメントが削除されたときの照合用） */
export interface FortuneViewer {
    userId: string;
    userName: string;
    messageId?: string;
}

// 取り消すときの照合に使うもの（API では返さない）。「試しに引く」なら viewer は null
interface QueuedDraw extends FortuneDraw {
    viewer: Pick<FortuneViewer, 'userId' | 'messageId'> | null;
    speechId: number | null;
}

export interface FortuneStore {
    // いま出ているものと順番待ち（古い順）
    draws: QueuedDraw[];
    // ID は起動時刻から振る（サーバーを再起動しても、開いたままのオーバーレイが新しいものを出し終えたものと取り違えないように）
    nextId: number;
    // 最後に引いた時刻（user_id ごと）
    lastDrawnAt: Map<string, number>;
    // まだ出していない文章（運勢ごと）。使い切るまで同じ文章を出さない
    remaining: Map<FortuneId, string[]>;
}

export const createFortuneStore = (): FortuneStore => ({draws: [], nextId: Date.now(), lastDrawnAt: new Map(), remaining: new Map()});

export type FortuneService = ReturnType<typeof createFortuneService>;

export function createFortuneService({store: ref, settings, speech, schedule}: {
    store: StateRef<FortuneStore>;
    settings: SettingsStore<FortuneSettings>;
    speech: Pick<SpeechService, 'enqueue' | 'remove'>;
    schedule: Pick<SalmonScheduleProvider, 'peek'>;
}) {
    const store = ref.get;

    /** 設定を保存する。無効にしたら、いま出ているものと順番待ちも取り消す（荒らしを止められるように） */
    function saveSettings(value: FortuneSettings): void {
        settings.save(value);
        if (!value.enabled) removeDraws(() => true);
    }

    /** 出し終えたものを捨てて、残り（いま出ているものと順番待ち）を返す */
    function activeDraws(now: number): QueuedDraw[] {
        const s = store();
        s.draws = s.draws.filter((draw) => now < draw.startAt + FORTUNE_DISPLAY_MS);
        return s.draws;
    }

    /** 当てはまるものを、画面（いま出ているものと順番待ち）と読み上げから外す。外したものがあれば true */
    function removeDraws(matches: (draw: QueuedDraw) => boolean): boolean {
        const s = store();
        const removed = s.draws.filter(matches);
        s.draws = s.draws.filter((draw) => !removed.includes(draw));
        for (const {speechId} of removed) if (speechId !== null) speech.remove(speechId);
        return removed.length > 0;
    }

    /** その人が引いたものを取り消す（BAN・タイムアウトされたとき） */
    const removeByUser = (userId: string): boolean => removeDraws(({viewer}) => viewer?.userId === userId);

    /** そのコメントで引いたものを取り消す（コメントが削除されたとき） */
    const removeByMessage = (messageId: string): boolean => removeDraws(({viewer}) => viewer?.messageId === messageId);

    function getData(now = Date.now()): FortuneData {
        // 引いたときに待たずに編成のブキを使えるよう、オーバーレイの問い合わせのついでに読み込んでおく（外部 API には 5 分に 1 回まで）
        schedule.peek();
        const draws = activeDraws(now).map(({id, userName, fortune, message, startAt}): FortuneDraw => ({id, userName, fortune, message, startAt}));
        return {draws, soundVolume: settings.load().soundVolume, serverTime: now};
    }

    /** いまのシフトの編成のブキ（わからなければ、クマサン印を除いたすべてのブキ） */
    const currentWeaponNames = (now: number): string[] => fortuneWeaponNames(pickCurrentSchedule(schedule.peek()?.entries ?? [], now));

    /** 運勢の文章を 1 つ選ぶ。同じ運勢の文章は、すべて出し切るまでくり返さない */
    function pickMessage(fortune: FortuneId, now: number, random: () => number): string {
        const s = store();
        const stock = s.remaining.get(fortune);
        const messages = stock && stock.length > 0 ? stock : [...FORTUNE_MESSAGES[fortune]];
        const [message] = messages.splice(Math.min(messages.length - 1, Math.floor(random() * messages.length)), 1);
        s.remaining.set(fortune, messages);
        return fillFortuneMessage(message, random, currentWeaponNames(now));
    }

    /** 1 件を引いて順番待ちに入れ、読み上げを予約する。順番待ちがいっぱいなら null */
    function enqueueDraw(userName: string, viewer: QueuedDraw['viewer'], fortune: FortuneId, now: number, random: () => number): FortuneDraw | null {
        const s = store();
        const draws = activeDraws(now);
        // いま出ているものを除いた数（引いたばかりで、まだ始まっていない先頭のものも「いま出ているもの」に数える）
        if (draws.length > FORTUNE_MAX_WAITING) return null;
        const last = draws.at(-1);
        const startAt = Math.max(now + FORTUNE_LEAD_MS, last ? last.startAt + FORTUNE_DISPLAY_MS : 0);
        const draw: FortuneDraw = {id: s.nextId++, userName: fortuneDisplayName(userName), fortune, message: pickMessage(fortune, now, random), startAt};
        // 順番待ちの結果が画面より先に読まれないよう、演出が始まる時刻まで待たせる
        const speechId = speech.enqueue(fortuneSpeechText(draw), startAt)?.id ?? null;
        s.draws = [...draws, {...draw, viewer, speechId}];
        return draw;
    }

    /** コメントで引く（Twitch / TikTok 連携スクリプトから）。同じ人は FORTUNE_USER_INTERVAL_MS に 1 回まで */
    function draw(
        {userId, userName, messageId}: FortuneViewer, now = Date.now(), random: () => number = Math.random,
    ): {result: FortuneDrawResult; fortune: FortuneId | null} {
        if (!settings.load().enabled) return {result: 'disabled', fortune: null};
        const {lastDrawnAt} = store();
        // 期限の過ぎた記録は消す（長い配信で増え続けないように）
        for (const [id, at] of lastDrawnAt) if (now - at >= FORTUNE_USER_INTERVAL_MS) lastDrawnAt.delete(id);
        if (lastDrawnAt.has(userId)) return {result: 'throttled', fortune: null};
        const drawn = enqueueDraw(userName, {userId, messageId}, pickFortune(random), now, random);
        if (!drawn) return {result: 'busy', fortune: null};
        lastDrawnAt.set(userId, now);
        return {result: 'queued', fortune: drawn.fortune};
    }

    /** 設定の画面の「試しに引く」。運勢を指定でき（null は抽選）、無効でも引ける */
    function drawTest(
        fortune: FortuneId | null, now = Date.now(), random: () => number = Math.random,
    ): {result: FortuneDrawResult; fortune: FortuneId | null} {
        const drawn = enqueueDraw(TEST_NAME, null, fortune ?? pickFortune(random), now, random);
        return drawn ? {result: 'queued', fortune: drawn.fortune} : {result: 'busy', fortune: null};
    }

    return {getData, getSettings: settings.load, saveSettings, draw, drawTest, removeByUser, removeByMessage};
}
