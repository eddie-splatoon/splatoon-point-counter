import {NextResponse} from 'next/server';

import {streamService} from '@/composition/container';
import {parseEvent} from '@/domain/stream/effect';
import {parseStreamSettingsUpdate} from '@/domain/stream/settings';
import {readJson} from '@/presentation/http/readJson';

export async function GET() {
    return NextResponse.json(streamService.getData());
}

/**
 * 設定を保存する。送った項目だけを書き換える（コントロールパネルが、変わった項目だけをその場で送る）。
 * スコア表示は /api/score-display、エフェクトは PATCH で別に送る
 */
export async function POST(request: Request) {
    const json = await readJson(request);
    if (json instanceof NextResponse) return json;
    const result = parseStreamSettingsUpdate(json.body);
    if (!result.ok) return NextResponse.json({message: result.message}, {status: 400});
    return NextResponse.json(streamService.updateSettings(result.update));
}

/**
 * エフェクトだけを出す（`{event: 'STAR'}` など）。コントロールパネルのボタン・文字起こしスクリプト（tools/caption-stt）・
 * バーンダウンのオーバーレイ（目標の達成で FIREWORKS）が呼ぶ。設定は変えない
 */
export async function PATCH(request: Request) {
    const json = await readJson(request);
    if (json instanceof NextResponse) return json;
    const parsed = parseEvent(json.body);
    if (typeof parsed === 'string') return NextResponse.json({message: parsed}, {status: 400});
    return NextResponse.json(streamService.showEffect(parsed.event));
}
