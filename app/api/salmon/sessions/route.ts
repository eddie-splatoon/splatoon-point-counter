import {NextResponse} from 'next/server';

import {readJson} from '@/presentation/http/readJson';

import {listSessions, startSession} from '../../../../lib/salmon';
import {MAX_TITLE_LENGTH} from '../../../../lib/salmonTypes';

/** 過去のセッション一覧（新しい順）と各セッションの合計 */
export async function GET() {
    return NextResponse.json(listSessions());
}

/** 新しいセッション（配信）を開始する。以降の記録はこのセッションに入る */
export async function POST(request: Request) {
    const json = await readJson(request);
    if (json instanceof NextResponse) return json;
    const {body} = json;

    const title = (body as {title?: unknown} | null)?.title;
    if (title !== undefined && typeof title !== 'string') {
        return NextResponse.json({message: 'title must be a string.'}, {status: 400});
    }

    return NextResponse.json(startSession((title ?? '').trim().slice(0, MAX_TITLE_LENGTH)));
}
