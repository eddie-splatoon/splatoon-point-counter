import {getDb} from './connection';

/** run の書き込みを 1 つにまとめ、例外なら全部戻す。すでにトランザクションの中なら、それに含める */
export function inTransaction<T>(run: () => T): T {
    const db = getDb();
    if (db.isTransaction) return run();
    db.exec('BEGIN');
    try {
        const result = run();
        db.exec('COMMIT');
        return result;
    } catch (error) {
        db.exec('ROLLBACK');
        throw error;
    }
}
