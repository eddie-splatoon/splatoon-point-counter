import type {DatabaseSync} from 'node:sqlite';

// salmon_jobs に後から追加した、バイトの詳細の列
const JOB_DETAIL_COLUMNS: [string, 'INTEGER' | 'TEXT'][] = [
    ['hazard_level', 'INTEGER'], ['grade_name', 'TEXT'], ['grade_point', 'INTEGER'], ['job_point', 'INTEGER'],
    ['job_score', 'INTEGER'], ['job_rate_x100', 'INTEGER'], ['clear_bonus', 'INTEGER'], ['team_golden_eggs', 'INTEGER'],
    ['team_power_eggs', 'INTEGER'], ['scale_bronze', 'INTEGER'], ['scale_silver', 'INTEGER'], ['scale_gold', 'INTEGER'],
    ['king_name', 'TEXT'], ['king_defeated', 'INTEGER'],
];

/** CREATE TABLE IF NOT EXISTS では既存のテーブルに列が増えないので、後から追加した列を足す */
export function migrate(db: DatabaseSync): void {
    const columnsOf = (table: string) => (db.prepare(`PRAGMA table_info(${table})`).all() as {name: string}[]).map((c) => c.name);
    const jobColumns = columnsOf('salmon_jobs');
    if (!jobColumns.includes('weapons')) db.exec("ALTER TABLE salmon_jobs ADD COLUMN weapons TEXT NOT NULL DEFAULT '[]'");
    if (!jobColumns.includes('played_at')) db.exec('ALTER TABLE salmon_jobs ADD COLUMN played_at TEXT');
    if (!jobColumns.includes('job_kind')) {
        // job_kind を足す前は EX-WAVE を wave = 4 で保存していた（バイトチームコンテストの WAVE 4 と重なるので 6 に移す）。
        // この時点ではバイトチームコンテストの記録は無いので、wave = 4 はすべて EX-WAVE。
        // 移行済みかは列の有無で決めるので、列の追加と移行を 1 つのトランザクションにする（途中で失敗したら列も足さない）
        db.exec('BEGIN');
        try {
            db.exec('ALTER TABLE salmon_jobs ADD COLUMN job_kind TEXT');
            db.exec('UPDATE salmon_job_waves SET wave = 6 WHERE wave = 4');
            db.exec('COMMIT');
        } catch (error) {
            db.exec('ROLLBACK');
            throw error;
        }
    }
    for (const [column, type] of JOB_DETAIL_COLUMNS) {
        if (!jobColumns.includes(column)) db.exec(`ALTER TABLE salmon_jobs ADD COLUMN ${column} ${type}`);
    }
    if (!columnsOf('salmon_imports').includes('recorded_count')) {
        db.exec('ALTER TABLE salmon_imports ADD COLUMN recorded_count INTEGER NOT NULL DEFAULT 0');
    }
}
