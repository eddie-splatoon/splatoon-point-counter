import {NextRequest, NextResponse} from 'next/server';

import {speechService} from '@/composition/container';

/**
 * 読み上げキューの 1 件を VOICEVOX で音声（wav）にして返す。
 * 任意の文を読ませないよう、キューにある id だけを受け付ける
 */
export async function GET(request: NextRequest) {
    try {
        const audio = await speechService.audioOf(Number(request.nextUrl.searchParams.get('id')));
        if (audio === 'notFound') return NextResponse.json({message: 'Speech not found.'}, {status: 404});
        if (audio === 'disabled') return NextResponse.json({message: 'Speech is disabled or no speaker is selected.'}, {status: 409});
        return new NextResponse(audio, {headers: {'Content-Type': 'audio/wav', 'Cache-Control': 'no-store'}});
    } catch (error) {
        console.error('Failed to synthesize speech with VOICEVOX:', error);
        return NextResponse.json({message: 'Failed to synthesize speech. Is VOICEVOX running?'}, {status: 502});
    }
}
