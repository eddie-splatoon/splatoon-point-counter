import {NextResponse} from 'next/server';

import {followersService} from '@/composition/container';
import {parseTikTokFollowers} from '@/domain/followers/followers';
import {readJson} from '@/presentation/http/readJson';

export async function GET() {
    return NextResponse.json(followersService.getTikTok());
}

/** 連携スクリプト（tools/tiktok-live）から、フォロワー数を受け取る */
export async function POST(request: Request) {
    const json = await readJson(request);
    if (json instanceof NextResponse) return json;

    const followers = parseTikTokFollowers(json.body);
    if (typeof followers === 'string') return NextResponse.json({message: followers}, {status: 400});
    return NextResponse.json(followersService.updateTikTok(followers));
}
