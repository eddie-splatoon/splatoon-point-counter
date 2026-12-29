import {NextResponse} from 'next/server';

import {drawFortune, drawTestFortune, getFortuneData, loadFortuneSettings, saveFortuneSettings} from '../../../lib/salmonFortune';
import {FORTUNE_USER_ID_MAX_LENGTH, FORTUNE_USER_NAME_MAX_LENGTH, isFortuneId, parseFortuneSettings} from '../../../lib/salmonFortuneTypes';

/** いま出ているシャケみくじと順番待ち（オーバーレイと音声専用オーバーレイが 0.5 秒ごとに問い合わせる）。`?view=settings` は設定 */
export async function GET(request: Request) {
    const view = new URL(request.url).searchParams.get('view');
    return NextResponse.json(view === 'settings' ? loadFortuneSettings() : getFortuneData());
}

// 他サイトからプリフライトなしで送れる text/plain などの「単純リクエスト」を拒否する
async function readJson(request: Request): Promise<{body: Record<string, unknown>} | NextResponse> {
    if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
        return NextResponse.json({message: 'Content-Type must be application/json.'}, {status: 415});
    }
    try {
        return {body: ((await request.json()) ?? {}) as Record<string, unknown>};
    } catch {
        return NextResponse.json({message: 'Invalid JSON.'}, {status: 400});
    }
}

const isText = (value: unknown, maxLength: number): value is string => typeof value === 'string' && value !== '' && value.length <= maxLength;

/**
 * `{action: 'draw', userId, userName}` はコメントで引く（Twitch / TikTok 連携スクリプトから）。
 * `{action: 'test', fortune?}` は設定の画面の「試しに引く」（fortune を省略すると抽選）。
 * 引けなかったとき（連投・順番待ちがいっぱい・無効）もエラーにせず result で返す
 */
export async function POST(request: Request) {
    const json = await readJson(request);
    if (json instanceof NextResponse) return json;
    const {action, userId, userName, fortune = null} = json.body;
    if (action === 'test') {
        if (fortune !== null && !isFortuneId(fortune)) return NextResponse.json({message: 'Unknown fortune.'}, {status: 400});
        return NextResponse.json(drawTestFortune(fortune));
    }
    if (action !== 'draw') return NextResponse.json({message: "action must be 'draw' or 'test'."}, {status: 400});
    if (!isText(userId, FORTUNE_USER_ID_MAX_LENGTH)) return NextResponse.json({message: 'userId is required.'}, {status: 400});
    if (!isText(userName, FORTUNE_USER_NAME_MAX_LENGTH)) return NextResponse.json({message: 'userName is required.'}, {status: 400});
    return NextResponse.json(drawFortune(userId, userName));
}

/** 設定の保存（コントロールパネルの設定の「シャケみくじ」） */
export async function PUT(request: Request) {
    const json = await readJson(request);
    if (json instanceof NextResponse) return json;
    const settings = parseFortuneSettings(json.body.settings);
    if (!settings) return NextResponse.json({message: 'Invalid settings.'}, {status: 400});
    saveFortuneSettings(settings);
    return NextResponse.json(settings);
}
