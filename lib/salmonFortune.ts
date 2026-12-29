// シャケみくじの抽選・順番待ち・設定（サーバー専用。node:sqlite に依存する）。
// 設定だけを SQLite の app_state に保存し、引いた人の名前・user_id はメモリだけに持つ。
// ルートごとにモジュールが別に読み込まれても共有できるよう globalThis に置く
import {getAppState, setAppState} from './db';
import {FORTUNE_MESSAGES} from './salmonFortuneMessages';
import {
    DEFAULT_FORTUNE_SETTINGS,
    fillFortuneMessage,
    FORTUNE_DISPLAY_MS,
    FORTUNE_LEAD_MS,
    FORTUNE_MAX_WAITING,
    FORTUNE_USER_INTERVAL_MS,
    FortuneData,
    fortuneDisplayName,
    FortuneDraw,
    FortuneDrawResult,
    FortuneId,
    FortuneSettings,
    fortuneSpeechText,
    fortuneWeaponNames,
    parseFortuneSettings,
    pickFortune,
} from './salmonFortuneTypes';
import {pickCurrentSchedule} from './salmonSchedule';
import {peekSalmonSchedule} from './salmonScheduleFetch';
import {enqueueSpeech, removeSpeech} from './speech';

export const FORTUNE_STATE_KEY = 'salmonFortune';
// 設定の画面の「試しに引く」で出す名前
export const FORTUNE_TEST_NAME = 'テスト';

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

interface FortuneStore {
    // いま出ているものと順番待ち（古い順）
    draws: QueuedDraw[];
    // ID は起動時刻から振る（サーバーを再起動しても、開いたままのオーバーレイが新しいものを出し終えたものと取り違えないように）
    nextId: number;
    // 最後に引いた時刻（user_id ごと）
    lastDrawnAt: Map<string, number>;
    // まだ出していない文章（運勢ごと）。使い切るまで同じ文章を出さない
    remaining: Map<FortuneId, string[]>;
}
const globalStore = globalThis as typeof globalThis & {__salmonFortune?: FortuneStore};
const emptyStore = (): FortuneStore => ({draws: [], nextId: Date.now(), lastDrawnAt: new Map(), remaining: new Map()});
const store = (): FortuneStore => (globalStore.__salmonFortune ??= emptyStore());

/**
 * **FOR TESTING PURPOSES ONLY**
 * Resets the in-memory fortune queue.
 */
export function __TEST_ONLY_resetSalmonFortune() {
    globalStore.__salmonFortune = emptyStore();
}

/** 保存済みの設定。未保存、または不正なら既定値 */
export const loadFortuneSettings = (): FortuneSettings => parseFortuneSettings(getAppState(FORTUNE_STATE_KEY)) ?? DEFAULT_FORTUNE_SETTINGS;

/** 設定を保存する。無効にしたら、いま出ているものと順番待ちも取り消す（荒らしを止められるように） */
export function saveFortuneSettings(settings: FortuneSettings): void {
    setAppState(FORTUNE_STATE_KEY, settings);
    if (!settings.enabled) removeDraws(() => true);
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
    for (const {speechId} of removed) if (speechId !== null) removeSpeech(speechId);
    return removed.length > 0;
}

/** その人が引いたものを取り消す（BAN・タイムアウトされたとき） */
export const removeFortuneByUser = (userId: string): boolean => removeDraws(({viewer}) => viewer?.userId === userId);

/** そのコメントで引いたものを取り消す（コメントが削除されたとき） */
export const removeFortuneByMessage = (messageId: string): boolean => removeDraws(({viewer}) => viewer?.messageId === messageId);

export function getFortuneData(now = Date.now()): FortuneData {
    // 引いたときに待たずに編成のブキを使えるよう、オーバーレイの問い合わせのついでに読み込んでおく（外部 API には 5 分に 1 回まで）
    peekSalmonSchedule();
    const draws = activeDraws(now).map(({id, userName, fortune, message, startAt}): FortuneDraw => ({id, userName, fortune, message, startAt}));
    return {draws, soundVolume: loadFortuneSettings().soundVolume, serverTime: now};
}

/** いまのシフトの編成のブキ（わからなければ、クマサン印を除いたすべてのブキ） */
const currentWeaponNames = (now: number): string[] => fortuneWeaponNames(pickCurrentSchedule(peekSalmonSchedule()?.entries ?? [], now));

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
    const speechId = enqueueSpeech(fortuneSpeechText(draw), startAt)?.id ?? null;
    s.draws = [...draws, {...draw, viewer, speechId}];
    return draw;
}

/** コメントで引く（Twitch / TikTok 連携スクリプトから）。同じ人は FORTUNE_USER_INTERVAL_MS に 1 回まで */
export function drawFortune(
    {userId, userName, messageId}: FortuneViewer, now = Date.now(), random: () => number = Math.random,
): {result: FortuneDrawResult; fortune: FortuneId | null} {
    if (!loadFortuneSettings().enabled) return {result: 'disabled', fortune: null};
    const {lastDrawnAt} = store();
    // 期限の過ぎた記録は消す（長い配信で増え続けないように）
    for (const [id, at] of lastDrawnAt) if (now - at >= FORTUNE_USER_INTERVAL_MS) lastDrawnAt.delete(id);
    if (lastDrawnAt.has(userId)) return {result: 'throttled', fortune: null};
    const draw = enqueueDraw(userName, {userId, messageId}, pickFortune(random), now, random);
    if (!draw) return {result: 'busy', fortune: null};
    lastDrawnAt.set(userId, now);
    return {result: 'queued', fortune: draw.fortune};
}

/** 設定の画面の「試しに引く」。運勢を指定でき（null は抽選）、無効でも引ける */
export function drawTestFortune(
    fortune: FortuneId | null, now = Date.now(), random: () => number = Math.random,
): {result: FortuneDrawResult; fortune: FortuneId | null} {
    const draw = enqueueDraw(FORTUNE_TEST_NAME, null, fortune ?? pickFortune(random), now, random);
    return draw ? {result: 'queued', fortune: draw.fortune} : {result: 'busy', fortune: null};
}
