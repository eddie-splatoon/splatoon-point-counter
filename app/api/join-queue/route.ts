import {NextResponse} from 'next/server';

import {joinQueueService} from '@/composition/container';
import {JOIN_ANNOUNCEMENT_KINDS, JoinAnnouncementKind} from '@/domain/joinQueue/messages';
import {JOIN_ARGS_MAX_LENGTH} from '@/domain/joinQueue/rating';
import {readJson} from '@/presentation/http/readJson';

/**
 * 受付の列。既定は配信画面用（番号・表示名だけ）、`?view=panel` は配信者の手元用（評価・注記つき）。
 * ほかの API と同じく localhost で使う前提で認証は無い（評価を出さないのは配信画面の話で、API では隠していない）
 */
export async function GET(request: Request) {
    const panel = new URL(request.url).searchParams.get('view') === 'panel';
    return NextResponse.json(panel ? joinQueueService.getPanelView() : joinQueueService.getPublicView());
}

// Twitch の ID は数字、message_id は UUID。長さだけ抑える（画面には出さない）
const isId = (value: unknown, max: number): value is string => typeof value === 'string' && value !== '' && value.length <= max;
const isText = (value: unknown, max: number): value is string => typeof value === 'string' && value.length <= max;
const badRequest = (message: string) => NextResponse.json({message}, {status: 400});

/**
 * - `{action: 'join', userId, userName, messageId, args}` / `{action: 'cancel', userId}`: Twitch 連携スクリプトから（チャットの !参加 / !取消）。
 *   応答の reply を返信する
 * - `{action: 'next' | 'open' | 'close'}` / `{action: 'remove', userId}`: コントロールパネルから
 * - `{action: 'removeMessage', messageId}` / `{action: 'removeUser', userId}`: Twitch 連携スクリプトから（チャットのメッセージの削除・BAN・タイムアウト）。
 *   列にいなくてもエラーにしない（`{removed}`）
 * - `{action: 'offline'}`: Twitch 連携スクリプトから（配信の終了）。受付終了と同じ
 * - `{action: 'reconnected'}`: Twitch 連携スクリプトから（EventSub に新しく接続し直した）。`{action: 'dismissReconnect'}` で手元の表示を消す
 * - `{action: 'streamer', rating: string | null}`: 配信者の評価を手元で入れる（null で取り込んだ記録に戻す）
 * - `{action: 'announce', kind: 'merge' | 'private'}`: 通常のバイトへの合流・プライベートバイトのお知らせを、
 *   テロップのコメントと同じ書き込み待ちに入れる（チャットに書き込んで読み上げる。書き込めなければ読み上げだけ）
 * - `{action: 'guide', show: boolean}`: 合流のしかたの説明（/join-guide-overlay）を出す・消す（JOIN_GUIDE_DURATION_MS で自動で消える）
 * - `{action: 'password', password: string}`: 説明に出す部屋のパスワード（数字。メモリだけ）
 */
export async function POST(request: Request) {
    const json = await readJson(request);
    if (json instanceof NextResponse) return json;
    const body = (json.body ?? {}) as Record<string, unknown>;
    const panelView = () => NextResponse.json(joinQueueService.getPanelView());
    switch (body.action) {
        case 'join': {
            const {userId, userName, messageId, args, attached = false} = body;
            if (!isId(userId, 64) || !isText(userName, 100) || !isId(messageId, 100) || !isText(args, 200) || typeof attached !== 'boolean') {
                return badRequest('userId, userName, messageId and args are required.');
            }
            return NextResponse.json(joinQueueService.join({userId, userName, messageId, args, attached}));
        }
        case 'cancel':
            if (!isId(body.userId, 64)) return badRequest('userId is required.');
            return NextResponse.json(joinQueueService.cancel(body.userId));
        case 'remove':
            if (!isId(body.userId, 64)) return badRequest('userId is required.');
            if (!joinQueueService.remove(body.userId)) return NextResponse.json({message: 'Not in the queue.'}, {status: 404});
            return panelView();
        case 'removeMessage':
            if (!isId(body.messageId, 100)) return badRequest('messageId is required.');
            return NextResponse.json({removed: joinQueueService.removeByMessage(body.messageId)});
        case 'removeUser':
            if (!isId(body.userId, 64)) return badRequest('userId is required.');
            return NextResponse.json({removed: joinQueueService.remove(body.userId)});
        case 'offline':
            joinQueueService.close();
            return NextResponse.json({ok: true});
        case 'reconnected':
            joinQueueService.setReconnectedAt(Date.now());
            return NextResponse.json({ok: true});
        case 'dismissReconnect':
            joinQueueService.setReconnectedAt(null);
            return panelView();
        case 'next':
            joinQueueService.callNext();
            return panelView();
        case 'open':
            joinQueueService.open();
            return panelView();
        case 'close':
            joinQueueService.close();
            return panelView();
        case 'streamer': {
            const {rating} = body;
            if (rating !== null && !isText(rating, JOIN_ARGS_MAX_LENGTH)) return badRequest(`rating must be a string up to ${JOIN_ARGS_MAX_LENGTH} characters or null.`);
            if (!joinQueueService.setStreamerRating(rating)) return badRequest('rating is not readable (e.g. でんせつ820).');
            return panelView();
        }
        case 'announce':
            if (!(JOIN_ANNOUNCEMENT_KINDS as readonly unknown[]).includes(body.kind)) return badRequest("kind must be 'merge' or 'private'.");
            return NextResponse.json(joinQueueService.announce(body.kind as JoinAnnouncementKind));
        case 'guide':
            if (typeof body.show !== 'boolean') return badRequest('show must be a boolean.');
            joinQueueService.showGuide(body.show);
            return panelView();
        case 'password':
            if (!isText(body.password, 20) || !joinQueueService.setPassword(body.password)) return badRequest('password must be 1-8 digits.');
            return panelView();
        default:
            return badRequest('Unknown action.');
    }
}
