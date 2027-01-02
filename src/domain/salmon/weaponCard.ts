// ブキ埋めカードの、保存する状態と入力の検証
import {isSalmonWeaponKey} from './weapons';

export interface WeaponCardState {
    startedAt: number; // これ以降に記録したバイトのブキで埋まる
    manual: {key: string; at: number}[]; // 手動で埋めたブキ
}

const isTimestamp = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0;

/** 保存値から状態を作る。未保存（null）・不正なら、すべての記録を対象にした手動分なしのカード */
export function parseStoredWeaponCard(stored: unknown): WeaponCardState {
    const saved = (stored ?? {}) as Record<string, unknown>;
    const startedAt = isTimestamp(saved.startedAt) ? saved.startedAt : 0;
    const manual = Array.isArray(saved.manual)
        ? saved.manual.filter((m): m is {key: string; at: number} => isSalmonWeaponKey(m?.key) && isTimestamp(m?.at))
        : [];
    return {startedAt, manual};
}

/** PATCH の本文を検証する。不正ならエラーメッセージを返す */
export function parseManualWeapon(body: unknown): {weapon: string; obtained: boolean} | string {
    const {weapon, obtained} = (body ?? {}) as Record<string, unknown>;
    if (!isSalmonWeaponKey(weapon)) return 'weapon must be a known weapon key.';
    if (typeof obtained !== 'boolean') return 'obtained must be a boolean.';
    return {weapon, obtained};
}
