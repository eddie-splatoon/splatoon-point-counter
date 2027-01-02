import {NextResponse} from 'next/server';

import {salmonImportService} from '@/composition/container';
import {parseImportResult} from '@/domain/salmon/importResult';
import {readJson} from '@/presentation/http/readJson';

/**
 * 取り込みの依頼の一覧（新しい順）。取り込みスクリプトは次を使う
 * - `?status=pending`: 処理待ちの依頼だけ（古い順）
 * - `?view=recorded`: 記録済みのバイトの日時と今のセッションの開始時刻（取りこぼしをどこまで遡るか決めるため）
 */
export async function GET(request: Request) {
    const params = new URL(request.url).searchParams;
    if (params.get('view') === 'recorded') return NextResponse.json(salmonImportService.getRecordedJobs());
    return NextResponse.json({imports: params.get('status') === 'pending' ? salmonImportService.listPending() : salmonImportService.list()});
}

/** 最新のリザルトの取り込みを依頼する。処理待ち・取り込み中の依頼があれば新しく作らずにそれを返す */
export async function POST(request: Request) {
    const json = await readJson(request);
    if (json instanceof NextResponse) return json;
    return NextResponse.json({import: salmonImportService.request()});
}

/**
 * 取り込みの開始（processing）・結果を書き込む（取り込みスクリプトから）。succeeded なら記録・スコア表示の更新・お祝いまで行う。
 * お祝いのテロップを出したら、応答の celebrated を true にする
 * （取り込みスクリプトは、そのときは「リザルトを記録しました」のテロップを出さない。お祝いを上書きしないように）
 */
export async function PATCH(request: Request) {
    const json = await readJson(request);
    if (json instanceof NextResponse) return json;
    const parsed = parseImportResult(json.body);
    if (typeof parsed === 'string') return NextResponse.json({message: parsed}, {status: 400});
    const result = await salmonImportService.report(parsed.id, parsed.result);
    if (result === 'notFound') return NextResponse.json({message: 'Import request in that state not found.'}, {status: 404});
    if (result === 'duplicate') return NextResponse.json({message: 'All jobs have already been recorded.'}, {status: 409});
    return NextResponse.json(result);
}
