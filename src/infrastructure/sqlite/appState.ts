import {SettingsStore} from '@/application/shared/ports';

import {getDb} from './connection';

/** app_state のキー。保存済みのデータがあるので変えない */
export const APP_STATE_KEYS = {
    joinQueueStats: 'joinQueueStats',
    salmonFortune: 'salmonFortune',
    scoreDisplay: 'scoreDisplay',
    screenStamp: 'screenStamp',
    screenStampStats: 'screenStampStats',
    sidePanel: 'sidePanel',
    streamSettings: 'streamSettings',
    telop: 'telop',
    voice: 'voice',
    weaponCard: 'weaponCard',
} as const;

/** app_state から JSON の値を読む。未保存なら null */
export function getAppState(key: string): unknown {
    const row = getDb().prepare('SELECT value FROM app_state WHERE key = ?').get(key) as {value: string} | undefined;
    if (!row) return null;
    try {
        return JSON.parse(row.value);
    } catch {
        return null;
    }
}

export function setAppState(key: string, value: unknown): void {
    getDb().prepare('INSERT INTO app_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
        .run(key, JSON.stringify(value));
}

/** app_state の 1 つのキーを、設定の保存先にする。parse は保存値（未保存なら null）から値を作る */
export const appStateStore = <T>(key: string, parse: (stored: unknown) => T): SettingsStore<T> => ({
    load: () => parse(getAppState(key)),
    save: (value) => setAppState(key, value),
    isStored: () => getAppState(key) !== null,
});
