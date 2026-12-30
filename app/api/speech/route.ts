import {NextResponse} from 'next/server';

import {SpeechData} from '@/application/speech/dto';
import {readJson} from '@/presentation/http/readJson';

import {enqueueSpeech, listReadySpeech} from '../../../lib/speech';

/** 読み上げキュー。音声専用オーバーレイ（/voice-overlay）が問い合わせ、まだ再生していないものを順に再生する */
export async function GET() {
    const data: SpeechData = {items: listReadySpeech(), serverTime: Date.now()};
    return NextResponse.json(data);
}

/** 読み上げキューに文を追加する。読み上げが無効、または話者が未選択なら 409 */
export async function POST(request: Request) {
    const json = await readJson(request);
    if (json instanceof NextResponse) return json;
    const {body} = json;

    const text = (body as {text?: unknown} | null)?.text;
    if (typeof text !== 'string' || text.trim() === '') {
        return NextResponse.json({message: 'text must be a non-empty string.'}, {status: 400});
    }

    const item = enqueueSpeech(text);
    if (!item) return NextResponse.json({message: 'Speech is disabled or no speaker is selected.'}, {status: 409});
    return NextResponse.json(item);
}
