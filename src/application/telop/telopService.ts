// 実況テロップの状態（いま出ているテロップ・Twitch のチャットへの書き込み待ち）とプリセット。
// /api/telop のほか、リザルトの取り込み（記録のお祝い）・視聴者参加の受付（お知らせ）からも使う
import {SettingsStore, StateRef} from '@/application/shared/ports';
import {SpeechService} from '@/application/speech/speechService';
import {
    FOLLOW_SPEECH_TEXT,
    FOLLOW_TELOP_COOLDOWN_MS,
    FOLLOW_TELOP_TEXT,
    Telop,
    TelopChatPost,
    TelopChatStatus,
    TelopEffect,
    TelopSettings,
} from '@/domain/telop/telop';

import {TelopData} from './dto';

// Twitch 連携スクリプトが拾わなければ（未起動）、この時間でコメントをあきらめてテロップ側で読み上げる
export const CHAT_PICKUP_TTL_MS = 3000;
// 拾った後に結果が届かなければ、この時間で読み上げずに捨てる（書き込めたかわからないので、二重に読まない）
export const CHAT_RESULT_TTL_MS = 30000;
const MAX_CHAT_POSTS = 20;

// いま出ているテロップはインメモリで持つ（字幕と同じく、再起動したら消えてよい）。プリセットは設定として保存する
export interface TelopState {
    current: Telop | null;
    revision: number;
    // Twitch のチャットへの書き込み待ち。ID は起動時刻から振る（再起動後に、スクリプトが試した ID と重ならないように）
    chatPosts: TelopChatPost[];
    nextChatId: number;
    // 最後にフォローのお礼を出した時刻（続いたフォローを 1 回にまとめるため）
    lastFollowTelopAt: number | null;
}

export const createTelopState = (): TelopState =>
    ({current: null, revision: 0, chatPosts: [], nextChatId: Date.now(), lastFollowTelopAt: null});

export type TelopService = ReturnType<typeof createTelopService>;

export function createTelopService({state: ref, settings, speech}: {
    state: StateRef<TelopState>;
    settings: SettingsStore<TelopSettings>;
    speech: Pick<SpeechService, 'enqueue'>;
}) {
    const state = ref.get;

    /** 期限を過ぎた書き込み待ちを外し、残りを返す。拾われなかったものは、読み上げる設定ならテロップ側で読み上げる */
    function listChatPosts(now = Date.now()): TelopChatPost[] {
        const s = state();
        s.chatPosts = s.chatPosts.filter((post) => {
            if (post.picked) return now - post.createdAt < CHAT_RESULT_TTL_MS;
            if (now - post.createdAt < CHAT_PICKUP_TTL_MS) return true;
            if (post.speak) speech.enqueue(post.text);
            return false;
        });
        return s.chatPosts;
    }

    const getData = (): TelopData =>
        ({presets: settings.load().presets, current: state().current, revision: state().revision, serverTime: Date.now()});

    /** テロップを出す（オーバーレイの表示を置き換える） */
    function show(telop: {text: string; followFont: boolean; effect: TelopEffect | null}, now: number): void {
        const s = state();
        s.revision += 1;
        s.current = {id: s.revision, ...telop, timestamp: now};
    }

    /**
     * Twitch のチャットへの書き込み待ちに入れる。書き込んだコメントは配信者のコメントとして読み上げられるので、ここでは読まない
     * （二重にならないように）。書き込めなかったときだけ、speak ならテロップ側で読む
     */
    function queueChatPost(text: string, speak: boolean, now = Date.now()): void {
        const s = state();
        listChatPosts(now);
        s.chatPosts = [...s.chatPosts, {id: s.nextChatId++, text, speak, picked: false, createdAt: now}].slice(-MAX_CHAT_POSTS);
    }

    /**
     * プリセットを出す。設定どおりに読み上げるが、speak が false なら読み上げない（文字起こしから出すときに、配信者の声と重ならないように）。
     * display が false のもの（コメントだけのプリセット）は、オーバーレイの表示を変えない。プリセットが無ければ false
     */
    function showPreset(presetId: unknown, speak: boolean | undefined): boolean {
        const preset = settings.load().presets.find((p) => p.id === presetId);
        if (!preset) return false;
        const shouldSpeak = preset.speak && speak !== false;
        const now = Date.now();
        if (preset.display) show({text: preset.text, followFont: preset.followFont, effect: null}, now);
        if (preset.chat) queueChatPost(preset.text, shouldSpeak, now);
        else if (shouldSpeak) speech.enqueue(preset.text);
        return true;
    }

    /** 自由入力の文を出す。コメントにはしない */
    function showText({text, followFont, speak}: {text: string; followFont: boolean; speak: boolean}): void {
        show({text, followFont, effect: null}, Date.now());
        if (speak) speech.enqueue(text);
    }

    /** フォローのお礼を出す。前回から FOLLOW_TELOP_COOLDOWN_MS 以内なら何もしない（レイドの後などに続けて出さない）。チャットには書き込まない */
    function showFollow(now = Date.now()): void {
        const s = state();
        if (s.lastFollowTelopAt !== null && now - s.lastFollowTelopAt < FOLLOW_TELOP_COOLDOWN_MS) return;
        s.lastFollowTelopAt = now;
        show({text: FOLLOW_TELOP_TEXT, followFont: true, effect: 'follow'}, now);
        speech.enqueue(FOLLOW_SPEECH_TEXT);
    }

    /**
     * サーモンランの記録のお祝いを出す。telop（画面用の短い文）を演出付きで出し、message（コメント・読み上げ用の文）を
     * チャットに書き込む（書き込めれば配信者のコメントとして読み上げられ、書き込めなければテロップ側で読み上げる）
     */
    function showCelebration(celebration: {telop: string; message: string}, now = Date.now()): void {
        show({text: celebration.telop, followFont: true, effect: 'record'}, now);
        queueChatPost(celebration.message, true, now);
    }

    /**
     * チャットへの書き込みの状況を反映して、残りの書き込み待ちを返す。
     * picked: 拾った（拾われないまま期限切れにしない）、sent: 書き込めた、failed: 書き込めなかった（読み上げる設定なら読み上げる）
     */
    function reportChatPost(id: number, status: TelopChatStatus): TelopChatPost[] | 'notFound' | 'notPicked' {
        const post = listChatPosts().find((p) => p.id === id);
        if (!post) return 'notFound';
        if (status === 'picked') {
            post.picked = true;
        } else if (!post.picked) {
            // 結果は拾ったものにだけ受け付ける（拾う前に sent で消されて書き込まれない、などを防ぐ）
            return 'notPicked';
        } else {
            const s = state();
            s.chatPosts = s.chatPosts.filter((p) => p.id !== id);
            if (status === 'failed' && post.speak) speech.enqueue(post.text);
        }
        return listChatPosts();
    }

    return {getData, savePresets: settings.save, showPreset, showText, showFollow, showCelebration, queueChatPost, listChatPosts, reportChatPost};
}
