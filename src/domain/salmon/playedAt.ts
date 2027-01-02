const PLAYED_AT_PATTERN = /^(\d{4})\/(\d{1,2})\/(\d{1,2}) (\d{1,2}):(\d{2})$/;
// イカリング3は日本時間で表示する
const JST_OFFSET_MS = 9 * 60 * 60_000;

/** イカリング3に表示されたバイトの日時（「2026/11/9 21:18」、日本時間）をエポックミリ秒にする。形が違えば null */
export function parsePlayedAt(playedAt: string): number | null {
    const match = PLAYED_AT_PATTERN.exec(playedAt);
    if (!match) return null;
    const [year, month, day, hour, minute] = match.slice(1).map(Number);
    return Date.UTC(year, month - 1, day, hour, minute) - JST_OFFSET_MS;
}
