// テスト専用。アプリのコードからは使わない
import {openDb, replaceDb} from '@/infrastructure/sqlite/connection';

import {memory} from './state';

/** 空の DB（メモリ上）に差し替え、メモリの状態を最初に戻す。各テストの前に呼ぶ */
export function resetForTest(): void {
    replaceDb(openDb(':memory:'));
    for (const state of Object.values(memory)) state.clear();
}
