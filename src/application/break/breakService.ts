// 休憩の状態。テロップと同じくインメモリで持つ（再起動したら休憩は解除されてよい）
import {StateRef} from '@/application/shared/ports';
import {SpeechService} from '@/application/speech/speechService';
import {BREAK_REMINDER_COOLDOWN_MS, BREAK_REMINDER_TEXT, BREAK_VOICE_GRACE_MS, BreakState} from '@/domain/break/break';

export interface BreakStore {
    startedAt: number | null;
    voiceHeardAt: number | null;
    lastReminderAt: number | null;
}
export const createBreakStore = (): BreakStore => ({startedAt: null, voiceHeardAt: null, lastReminderAt: null});

export type HeardResult = 'idle' | 'ended' | 'grace' | 'reminded' | 'noted';

export function createBreakService({store, speech}: {store: StateRef<BreakStore>; speech: Pick<SpeechService, 'enqueue'>}) {
    function getState(now = Date.now()): BreakState {
        const s = store.get();
        return {active: s.startedAt !== null, startedAt: s.startedAt, voiceHeardAt: s.voiceHeardAt, serverTime: now};
    }

    /** 休憩を始める。休憩中ならそのまま（押し直しで経過時間を戻さない） */
    function start(now = Date.now()): BreakState {
        const s = store.get();
        if (s.startedAt === null) store.set({...createBreakStore(), startedAt: now});
        return getState(now);
    }

    function end(now = Date.now()): BreakState {
        store.set(createBreakStore());
        return getState(now);
    }

    /**
     * 休憩中に配信者の声を拾ったとき（文字起こしスクリプトから）。resume（「ただいま」などの合言葉）なら休憩を終わる。
     * そうでなければ、開始から BREAK_VOICE_GRACE_MS を過ぎていれば解除忘れとして記録し、読み上げで知らせる（BREAK_REMINDER_COOLDOWN_MS は読み直さない）
     */
    function heardVoice(resume: boolean, now = Date.now()): {result: HeardResult; state: BreakState} {
        const s = store.get();
        if (s.startedAt === null) return {result: 'idle', state: getState(now)};
        if (resume) return {result: 'ended', state: end(now)};
        if (now - s.startedAt < BREAK_VOICE_GRACE_MS) return {result: 'grace', state: getState(now)};
        s.voiceHeardAt = now;
        if (s.lastReminderAt !== null && now - s.lastReminderAt < BREAK_REMINDER_COOLDOWN_MS) {
            return {result: 'noted', state: getState(now)};
        }
        s.lastReminderAt = now;
        speech.enqueue(BREAK_REMINDER_TEXT);
        return {result: 'reminded', state: getState(now)};
    }

    return {getState, start, end, heardVoice};
}
