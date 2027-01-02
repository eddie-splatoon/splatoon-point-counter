import {NextResponse} from 'next/server';

import {setAppState} from '@/infrastructure/sqlite/appState';
import {readJson} from '@/presentation/http/readJson';

import {VOICE_STATE_KEY, loadVoiceSettings} from '../../../lib/speech';
import {parseVoiceSettings} from '../../../lib/voiceTypes';

/** 読み上げの設定（有効/無効・話者・速度・音量）。未保存、または不正なら既定値（読み上げ無効） */
export async function GET() {
    return NextResponse.json(loadVoiceSettings());
}

export async function POST(request: Request) {
    const json = await readJson(request);
    if (json instanceof NextResponse) return json;
    const {body} = json;

    const settings = parseVoiceSettings(body);
    if (typeof settings === 'string') return NextResponse.json({message: settings}, {status: 400});

    setAppState(VOICE_STATE_KEY, settings);
    return NextResponse.json(settings);
}
