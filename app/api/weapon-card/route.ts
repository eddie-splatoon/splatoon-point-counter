import {NextResponse} from 'next/server';

import {readJson, rejectNonJson} from '@/presentation/http/readJson';

import {getWeaponCard, parseManualWeapon, setManualWeapon, startWeaponCard} from '../../../lib/weaponCard';

/** ブキ埋めカードの状態 */
export async function GET() {
    return NextResponse.json(getWeaponCard());
}

/** 手動で埋める / 外す: {weapon, obtained} */
export async function PATCH(request: Request) {
    const json = await readJson(request);
    if (json instanceof NextResponse) return json;

    const parsed = parseManualWeapon(json.body);
    if (typeof parsed === 'string') return NextResponse.json({message: parsed}, {status: 400});
    return NextResponse.json(setManualWeapon(parsed.weapon, parsed.obtained));
}

/** 新しいカードを始める */
export async function POST(request: Request) {
    return rejectNonJson(request) ?? NextResponse.json(startWeaponCard());
}
