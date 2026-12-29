import {NextResponse} from 'next/server';

export interface TikTokData {
    followerTotal: number | null; // null: tools/tiktok-live から未受信
    lastFollowAt: number | null; // 最後にフォローを受信した時刻（フォローした人の名前・ID は保持しない）
    updatedAt: number | null;
    revision: number; // For forcing re-renders in clients
}

// TikTok のデータをインメモリで保持するストア（連携スクリプトが 60 秒ごとに送り直すので、再起動で消えてよい）
export const getInitialTikTokData = (): TikTokData => ({
    followerTotal: null,
    lastFollowAt: null,
    updatedAt: null,
    revision: 0,
});

let tiktokData: TikTokData = getInitialTikTokData();

/**
 * **FOR TESTING PURPOSES ONLY**
 * Overwrites the current in-memory tiktokData object.
 * @param data The data to set.
 */
export function __TEST_ONLY_setTikTokData(data: TikTokData) {
    tiktokData = data;
}

const isNonNegativeInteger = (value: unknown): value is number =>
    typeof value === 'number' && Number.isInteger(value) && value >= 0;

export async function GET() {
    return NextResponse.json(tiktokData);
}

export async function POST(request: Request) {
    // 他サイトからプリフライトなしで送れる text/plain などの「単純リクエスト」を拒否する
    if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
        return NextResponse.json({message: 'Content-Type must be application/json.'}, {status: 415});
    }

    let body: unknown;
    try {
        body = await request.json();
    } catch {
        return NextResponse.json({message: 'Invalid JSON.'}, {status: 400});
    }

    const {followerTotal, lastFollowAt} = (body ?? {}) as {followerTotal?: unknown; lastFollowAt?: unknown};
    if (!isNonNegativeInteger(followerTotal)) {
        return NextResponse.json({message: 'followerTotal must be a non-negative integer.'}, {status: 400});
    }
    if (lastFollowAt !== null && !isNonNegativeInteger(lastFollowAt)) {
        return NextResponse.json({message: 'lastFollowAt must be null or a timestamp.'}, {status: 400});
    }

    tiktokData = {followerTotal, lastFollowAt, updatedAt: Date.now(), revision: tiktokData.revision + 1};

    return NextResponse.json(tiktokData);
}
