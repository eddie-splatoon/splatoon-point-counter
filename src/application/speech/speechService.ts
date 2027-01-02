// 合成音声の読み上げキューと設定
import {SettingsStore, StateRef} from '@/application/shared/ports';
import {
    MAX_SPEECH_QUEUE,
    SPEECH_TTL_MS,
    SpeakableVoiceSettings,
    SpeechItem,
    VoiceSettings,
    canSpeak,
    normalizeSpeechText,
} from '@/domain/speech/voice';

import {SpeechSynthesizer} from './ports';

// 読み上げキューはインメモリ。/api/speech と /api/telop など複数のルートから使う
export interface SpeechQueue {
    items: SpeechItem[];
    nextId: number;
    // 合成した音声。同じ ID を何度要求されても VOICEVOX で合成するのは1回だけにする
    audio: Map<number, Promise<ArrayBuffer>>;
}

// ID は起動時刻から振る。サーバーを再起動しても前の ID より大きくなるので、
// 開いたままのオーバーレイが新しい読み上げを「再生済み」と取り違えない
export const createSpeechQueue = (): SpeechQueue => ({items: [], nextId: Date.now(), audio: new Map()});

export type SpeechService = ReturnType<typeof createSpeechService>;

export function createSpeechService({queue: ref, settings, synthesizer}: {
    queue: StateRef<SpeechQueue>;
    settings: SettingsStore<VoiceSettings>;
    synthesizer: SpeechSynthesizer;
}) {
    const queue = (): SpeechQueue => {
        const q = ref.get();
        // 開発サーバーの再読み込みで、audio が無い以前の形のキューが globalThis に残っていることがある
        q.audio ??= new Map();
        return q;
    };

    /** 古いものを捨てた読み上げキュー */
    function list(now = Date.now()): SpeechItem[] {
        const q = queue();
        q.items = q.items.filter((item) => now - item.createdAt < SPEECH_TTL_MS);
        for (const id of q.audio.keys()) {
            if (!q.items.some((item) => item.id === id)) q.audio.delete(id);
        }
        return q.items;
    }

    /** もう再生してよいもの（始める時刻を指定して予約したものは、その時刻まで含めない） */
    const listReady = (now = Date.now()): SpeechItem[] => list(now).filter((item) => item.createdAt <= now);

    /**
     * 読み上げキューに追加する。読み上げが無効、話者が未選択、文が空なら追加せず null。
     * startAt を先の時刻にすると、その時刻まで再生を待たせる（シャケみくじの演出に合わせるなど。捨てるまでの時間もそこから数える）
     */
    function enqueue(text: string, startAt = Date.now()): SpeechItem | null {
        const normalized = normalizeSpeechText(text);
        if (!canSpeak(settings.load()) || normalized === null) return null;
        const q = queue();
        const item: SpeechItem = {id: q.nextId++, text: normalized, createdAt: startAt};
        // 溜まりすぎたら古いものから捨てる
        q.items = [...list(), item].slice(-MAX_SPEECH_QUEUE);
        return item;
    }

    /** 読み上げキューから外す（予約した読み上げの取り消し。再生が始まっているものは止まらない） */
    function remove(id: number): void {
        const q = queue();
        q.items = q.items.filter((item) => item.id !== id);
        q.audio.delete(id);
    }

    /** 合成は ID ごとに 1 回だけ行い、失敗したら次の要求で合成し直す */
    function synthesizeOnce(item: SpeechItem, voice: SpeakableVoiceSettings): Promise<ArrayBuffer> {
        const q = queue();
        const cached = q.audio.get(item.id);
        if (cached) return cached;
        const audio = synthesizer.synthesize(item.text, voice);
        audio.catch(() => q.audio.delete(item.id));
        q.audio.set(item.id, audio);
        return audio;
    }

    /** キューの 1 件の音声。任意の文を読ませないよう、キューにある id だけを受け付ける。合成できなければ Promise が失敗する */
    function audioOf(id: number): Promise<ArrayBuffer> | 'notFound' | 'disabled' {
        const item = list().find((i) => i.id === id);
        if (!item) return 'notFound';
        const voice = settings.load();
        return canSpeak(voice) ? synthesizeOnce(item, voice) : 'disabled';
    }

    return {
        /** 読み上げの設定。未保存、または不正なら既定値（読み上げ無効） */
        loadSettings: settings.load,
        saveSettings: settings.save,
        speakers: synthesizer.speakers,
        list,
        listReady,
        enqueue,
        remove,
        audioOf,
    };
}
