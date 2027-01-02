import {NextResponse} from 'next/server';

import {captionService} from '@/composition/container';
import {readJson} from '@/presentation/http/readJson';

export async function GET() {
    return NextResponse.json(captionService.getData());
}

/** 字幕を 1 行足す（文字起こしスクリプトから） */
export async function POST(request: Request) {
    const json = await readJson(request);
    if (json instanceof NextResponse) return json;
    const {body} = json;

    const text = (body as {text?: unknown} | null)?.text;
    if (typeof text !== 'string' || text.trim() === '') {
        return NextResponse.json({message: 'text must be a non-empty string.'}, {status: 400});
    }
    return NextResponse.json(captionService.add(text));
}

export async function DELETE() {
    return NextResponse.json(captionService.clear());
}
