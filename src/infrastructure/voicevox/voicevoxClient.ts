import {SpeechSynthesizer} from '@/application/speech/ports';
import {SpeakableVoiceSettings, parseSpeakers} from '@/domain/speech/voice';
import {readLimitedBytes} from '@/infrastructure/http/readLimitedBytes';

// 配信 PC で起動した VOICEVOX（アプリか Docker の voicevox_engine）。Docker でこのアプリを動かすときは host.docker.internal などに変える
const VOICEVOX_URL = (process.env.VOICEVOX_URL || 'http://localhost:50021').replace(/\/+$/, '');
// VOICEVOX が応答しないまま待ち続けると、オーバーレイの再生が止まるので打ち切る
const VOICEVOX_TIMEOUT_MS = 10_000;
// VOICEVOX の応答の上限。100 文字の wav は数 MB 程度なので、異常に大きい応答は読み込みながら打ち切る（メモリを使い切らないように）
const MAX_AUDIO_QUERY_BYTES = 1_000_000;
export const MAX_WAV_BYTES = 20_000_000;

async function voicevoxFetch(path: string, init?: RequestInit): Promise<Response> {
    const res = await fetch(`${VOICEVOX_URL}${path}`, {...init, cache: 'no-store', signal: AbortSignal.timeout(VOICEVOX_TIMEOUT_MS)});
    if (!res.ok) throw new Error(`VOICEVOX ${path.split('?')[0]} returned ${res.status}`);
    return res;
}

async function synthesize(text: string, settings: SpeakableVoiceSettings): Promise<ArrayBuffer> {
    const speaker = encodeURIComponent(String(settings.speakerId));
    const queryRes = await voicevoxFetch(`/audio_query?text=${encodeURIComponent(text)}&speaker=${speaker}`, {method: 'POST'});
    const query: unknown = JSON.parse(new TextDecoder().decode(await readLimitedBytes(queryRes, MAX_AUDIO_QUERY_BYTES, 'VOICEVOX')));
    if (typeof query !== 'object' || query === null || Array.isArray(query)) throw new Error('VOICEVOX returned an unexpected audio query');
    const res = await voicevoxFetch(`/synthesis?speaker=${speaker}`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({...query, speedScale: settings.speedScale, volumeScale: settings.volumeScale}),
    });
    const wav = await readLimitedBytes(res, MAX_WAV_BYTES, 'VOICEVOX');
    return wav.buffer.slice(wav.byteOffset, wav.byteOffset + wav.byteLength) as ArrayBuffer;
}

export const voicevoxClient: SpeechSynthesizer = {
    speakers: async () => parseSpeakers(await (await voicevoxFetch('/speakers')).json()),
    synthesize,
};
