import {NextResponse} from 'next/server';

import {scoreDisplayService} from '@/composition/container';
import {parseScoreDisplayUpdate} from '@/domain/stream/scoreDisplay';
import {readJson} from '@/presentation/http/readJson';

/** スコア表示（ラベル・値）と、リザルトの取り込みで自動更新するかの設定 */
export async function GET() {
    return NextResponse.json(scoreDisplayService.get());
}

/** 送った項目だけを書き換える（コントロールパネルのスコア表示タブから） */
export async function PATCH(request: Request) {
    const json = await readJson(request);
    if (json instanceof NextResponse) return json;
    const {body} = json;
    const update = parseScoreDisplayUpdate(body);
    if (typeof update === 'string') return NextResponse.json({message: update}, {status: 400});
    return NextResponse.json(scoreDisplayService.update(update));
}
