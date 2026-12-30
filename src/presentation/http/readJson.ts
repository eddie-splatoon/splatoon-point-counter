import {NextResponse} from 'next/server';

/**
 * Content-Type が JSON でなければ 415 の応答、JSON なら null。
 * 他サイトからプリフライトなしで送れる text/plain などの「単純リクエスト」を拒否するため、本文を使わないルートでも確かめる
 */
export function rejectNonJson(request: Request): NextResponse | null {
    if (request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) return null;
    return NextResponse.json({message: 'Content-Type must be application/json.'}, {status: 415});
}

/** JSON の本文。Content-Type が JSON でなければ 415、壊れていれば 400 の応答を返す（呼び出し側は、そのまま返す） */
export async function readJson(request: Request): Promise<{body: unknown} | NextResponse> {
    const rejected = rejectNonJson(request);
    if (rejected) return rejected;
    try {
        return {body: await request.json()};
    } catch {
        return NextResponse.json({message: 'Invalid JSON.'}, {status: 400});
    }
}
