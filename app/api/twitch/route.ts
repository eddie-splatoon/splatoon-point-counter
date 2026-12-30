import {NextResponse} from 'next/server';

import {followersService} from '@/composition/container';
import {parseTwitchFollowers} from '@/domain/followers/followers';
import {readJson} from '@/presentation/http/readJson';

export async function GET() {
    return NextResponse.json(followersService.getTwitch());
}

/** 連携スクリプト（tools/twitch-eventsub）から、フォロワー数を受け取る */
export async function POST(request: Request) {
    const json = await readJson(request);
    if (json instanceof NextResponse) return json;

    const followers = parseTwitchFollowers(json.body);
    if (typeof followers === 'string') return NextResponse.json({message: followers}, {status: 400});
    return NextResponse.json(followersService.updateTwitch(followers));
}
