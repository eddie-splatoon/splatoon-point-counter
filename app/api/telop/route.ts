import {NextResponse} from 'next/server';

import {telopService} from '@/composition/container';
import {MAX_TELOP_LENGTH, TELOP_CHAT_STATUSES, TelopChatStatus, normalizeTelopText, parseTelopSettings} from '@/domain/telop/telop';
import {readJson} from '@/presentation/http/readJson';

/** `?view=chat` なら Twitch のチャットへの書き込み待ち（Twitch 連携スクリプト用）、それ以外はテロップの状態 */
export async function GET(request?: Request) {
    // 拾われないまま期限を過ぎた書き込み待ちは、オーバーレイの問い合わせのたびに片付ける（テロップ側で読み上げる）
    const chatPosts = telopService.listChatPosts();
    if (request && new URL(request.url).searchParams.get('view') === 'chat') {
        return NextResponse.json({chatPosts});
    }
    return NextResponse.json(telopService.getData());
}

/**
 * テロップを出す。`{presetId, speak?}` でプリセットを、`{text, followFont?, speak?}` で自由入力の文を出す（Stream Deck などからも同じ形で送れる）。
 * 自由入力の followFont（共通設定のフォントで表示するか）は省略すると true、speak（読み上げるか）は省略すると false。
 * プリセットはその設定どおりに読み上げるが、`speak: false` なら読み上げない。
 * `{event: 'follow'}` はフォローのお礼（Twitch 連携スクリプトがフォローのたびに送る）。文言は固定で、演出付きで出して読み上げる
 */
export async function POST(request: Request) {
    const json = await readJson(request);
    if (json instanceof NextResponse) return json;
    const {presetId, text, followFont = true, speak, event} = (json.body ?? {}) as Record<string, unknown>;
    if (event !== undefined) {
        if (event !== 'follow' || presetId !== undefined || text !== undefined) {
            return NextResponse.json({message: "event must be 'follow' and cannot be combined with presetId or text."}, {status: 400});
        }
        telopService.showFollow();
        return NextResponse.json(telopService.getData());
    }
    if (speak !== undefined && typeof speak !== 'boolean') {
        return NextResponse.json({message: 'speak must be a boolean.'}, {status: 400});
    }

    if (presetId !== undefined) {
        if (!telopService.showPreset(presetId, speak)) return NextResponse.json({message: 'Preset not found.'}, {status: 404});
    } else {
        const telopText = typeof text === 'string' ? normalizeTelopText(text) : null;
        if (telopText === null || typeof followFont !== 'boolean') {
            return NextResponse.json({message: `Either presetId or a non-empty text of up to ${MAX_TELOP_LENGTH} characters (with optional booleans followFont and speak) is required.`}, {status: 400});
        }
        telopService.showText({text: telopText, followFont, speak: speak === true});
    }
    return NextResponse.json(telopService.getData());
}

/** Twitch 連携スクリプトから、チャットへの書き込みの状況（`{chatId, status}`。picked / sent / failed）を受け取る */
export async function PATCH(request: Request) {
    const json = await readJson(request);
    if (json instanceof NextResponse) return json;
    const {chatId, status} = (json.body ?? {}) as Record<string, unknown>;
    if (typeof chatId !== 'number' || !(TELOP_CHAT_STATUSES as readonly unknown[]).includes(status)) {
        return NextResponse.json({message: `chatId (number) and status (${TELOP_CHAT_STATUSES.join(' | ')}) are required.`}, {status: 400});
    }
    const chatPosts = telopService.reportChatPost(chatId, status as TelopChatStatus);
    if (chatPosts === 'notFound') return NextResponse.json({message: 'Chat post not found.'}, {status: 404});
    if (chatPosts === 'notPicked') return NextResponse.json({message: 'Chat post has not been picked.'}, {status: 409});
    return NextResponse.json({chatPosts});
}

/** プリセットを保存する */
export async function PUT(request: Request) {
    const json = await readJson(request);
    if (json instanceof NextResponse) return json;

    const settings = parseTelopSettings(json.body);
    if (typeof settings === 'string') return NextResponse.json({message: settings}, {status: 400});

    telopService.savePresets(settings);
    return NextResponse.json(telopService.getData());
}
