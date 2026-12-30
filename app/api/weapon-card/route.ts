import {NextResponse} from 'next/server';

import {weaponCardService} from '@/composition/container';
import {parseManualWeapon} from '@/domain/salmon/weaponCard';
import {readJson, rejectNonJson} from '@/presentation/http/readJson';

/** ブキ埋めカードの状態 */
export async function GET() {
    return NextResponse.json(weaponCardService.getCard());
}

/** 手動で埋める / 外す: {weapon, obtained} */
export async function PATCH(request: Request) {
    const json = await readJson(request);
    if (json instanceof NextResponse) return json;

    const parsed = parseManualWeapon(json.body);
    if (typeof parsed === 'string') return NextResponse.json({message: parsed}, {status: 400});
    return NextResponse.json(weaponCardService.setManual(parsed.weapon, parsed.obtained));
}

/** 新しいカードを始める */
export async function POST(request: Request) {
    return rejectNonJson(request) ?? NextResponse.json(weaponCardService.start());
}
