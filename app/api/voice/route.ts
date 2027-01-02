import {NextResponse} from 'next/server';

import {speechService} from '@/composition/container';
import {parseVoiceSettings} from '@/domain/speech/voice';
import {readJson} from '@/presentation/http/readJson';

/** 読み上げの設定（有効/無効・話者・速度・音量）。未保存、または不正なら既定値（読み上げ無効） */
export async function GET() {
    return NextResponse.json(speechService.loadSettings());
}

export async function POST(request: Request) {
    const json = await readJson(request);
    if (json instanceof NextResponse) return json;
    const {body} = json;

    const settings = parseVoiceSettings(body);
    if (typeof settings === 'string') return NextResponse.json({message: settings}, {status: 400});

    speechService.saveSettings(settings);
    return NextResponse.json(settings);
}
