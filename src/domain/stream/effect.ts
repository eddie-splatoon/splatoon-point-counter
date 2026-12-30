// 配信画面のエフェクト

// オーバーレイが表示できるエフェクト（lastEvent.name）。SHOOTING_STAR（流れ星）は TikTok のギフトで出す
export const EFFECT_NAMES = ['LOVE', 'STAR', 'SPARKLE', 'BUBBLE', 'SHOOTING_STAR'] as const;
// PATCH {event} で出せるもの。FIREWORKS はバーンダウンのオーバーレイが目標の達成で出す
export const EVENT_NAMES = [...EFFECT_NAMES, 'FIREWORKS'] as const;
export type EventName = typeof EVENT_NAMES[number];

/** PATCH /api/stream-data の本文（{event}）を検証する。不正ならエラーメッセージ */
export function parseEvent(body: unknown): {event: EventName} | string {
    const event = (body as {event?: unknown} | null)?.event;
    const name = EVENT_NAMES.find((n) => n === event);
    return name === undefined ? `event must be one of ${EVENT_NAMES.join(', ')}.` : {event: name};
}
