import {NextResponse} from 'next/server';

import {getAppState, setAppState} from '@/infrastructure/sqlite/appState';
import {readJson} from '@/presentation/http/readJson';

import {SIDE_PANEL_STATE_KEY as STATE_KEY, getDefaultSidePanelSettings, parseSidePanelSettings} from '../../../lib/sidePanelTypes';

/** 保存済みの設定。未保存、または保存後にスロットが無くなるなどして不正なら既定値 */
export async function GET() {
    const saved = parseSidePanelSettings(getAppState(STATE_KEY));
    return NextResponse.json(typeof saved === 'string' ? getDefaultSidePanelSettings() : saved);
}

export async function POST(request: Request) {
    const json = await readJson(request);
    if (json instanceof NextResponse) return json;
    const {body} = json;

    const settings = parseSidePanelSettings(body);
    if (typeof settings === 'string') return NextResponse.json({message: settings}, {status: 400});

    setAppState(STATE_KEY, settings);
    return NextResponse.json(settings);
}
