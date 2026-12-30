import {mkdirSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';

import {migrate} from './migrations';
import {SCHEMA} from './schema';

export function openDb(path: string): DatabaseSync {
    if (path !== ':memory:') mkdirSync(dirname(path), {recursive: true});
    const db = new DatabaseSync(path);
    db.exec('PRAGMA foreign_keys = ON;');
    db.exec(SCHEMA);
    migrate(db);
    return db;
}

let db: DatabaseSync | null = null;

/** 共有の接続。使うときに初めて開く（next build がルートを読み込んだだけでは DB を作らないように） */
export function getDb(): DatabaseSync {
    db ??= openDb(process.env.OVERLAY_DB_PATH ?? resolve(process.cwd(), 'data/overlay.db'));
    return db;
}

/**
 * **FOR TESTING PURPOSES ONLY**
 * Replaces the shared database (e.g. with a fresh in-memory one).
 */
export function __TEST_ONLY_setDb(database: DatabaseSync) {
    db = database;
}
