import {NextResponse} from 'next/server';

import {salmonSchedule} from '@/composition/container';

/** サーモンランのスケジュール。取得に失敗したら直前に取れた値を返す */
export async function GET() {
    const schedule = await salmonSchedule.get();
    if (!schedule) return NextResponse.json({message: 'Failed to fetch the salmon run schedule.'}, {status: 502});
    return NextResponse.json(schedule);
}
