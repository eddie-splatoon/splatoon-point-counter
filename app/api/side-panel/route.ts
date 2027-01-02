import {NextResponse} from 'next/server';

import {sidePanelSettings} from '@/composition/container';
import {parseSidePanelSettings} from '@/domain/sidePanel/settings';
import {readJson} from '@/presentation/http/readJson';

export async function GET() {
    return NextResponse.json(sidePanelSettings.load());
}

export async function POST(request: Request) {
    const json = await readJson(request);
    if (json instanceof NextResponse) return json;

    const settings = parseSidePanelSettings(json.body);
    if (typeof settings === 'string') return NextResponse.json({message: settings}, {status: 400});

    sidePanelSettings.save(settings);
    return NextResponse.json(settings);
}
