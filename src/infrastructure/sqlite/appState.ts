import {getDb} from './connection';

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
