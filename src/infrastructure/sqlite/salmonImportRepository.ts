// リザルトの取り込みの依頼（salmon_imports）
import {SalmonImportRepository} from '@/application/salmon/ports';
import {CAPTURE_FILE_PATTERN, SalmonImportRequest, SalmonImportStatus} from '@/domain/salmon/importRequest';

import {getDb} from './connection';

interface ImportRow {
    id: number;
    status: SalmonImportStatus;
    requested_at: number;
    started_at: number | null;
    completed_at: number | null;
    job_id: number | null;
    played_at: string | null;
    recorded_count: number;
    captures: string;
    error: string | null;
}

const parseStoredCaptures = (value: string): string[] => {
    try {
        const parsed: unknown = JSON.parse(value);
        return Array.isArray(parsed) ? parsed.filter((c): c is string => typeof c === 'string' && CAPTURE_FILE_PATTERN.test(c)) : [];
    } catch {
        return [];
    }
};

const toImport = (row: ImportRow): SalmonImportRequest => ({
    id: row.id,
    status: row.status,
    requestedAt: row.requested_at,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    jobId: row.job_id,
    playedAt: row.played_at,
    recordedCount: row.recorded_count,
    captures: parseStoredCaptures(row.captures),
    error: row.error,
});

const find = (id: number): SalmonImportRequest | null => {
    const row = getDb().prepare('SELECT * FROM salmon_imports WHERE id = ?').get(id) as ImportRow | undefined;
    return row ? toImport(row) : null;
};

export const salmonImportRepository: SalmonImportRepository = {
    find,
    findActive: () => {
        const row = getDb().prepare("SELECT * FROM salmon_imports WHERE status IN ('pending', 'processing') ORDER BY id LIMIT 1").get() as ImportRow | undefined;
        return row ? toImport(row) : null;
    },
    add: (requestedAt) => {
        const {lastInsertRowid} = getDb().prepare("INSERT INTO salmon_imports (status, requested_at) VALUES ('pending', ?)").run(requestedAt);
        return find(Number(lastInsertRowid))!;
    },
    listPending: () => (getDb().prepare("SELECT * FROM salmon_imports WHERE status = 'pending' ORDER BY id").all() as unknown as ImportRow[]).map(toImport),
    list: (limit) => (getDb().prepare('SELECT * FROM salmon_imports ORDER BY id DESC LIMIT ?').all(limit) as unknown as ImportRow[]).map(toImport),
    failPendingBefore: (before, completedAt, error) => {
        getDb().prepare("UPDATE salmon_imports SET status = 'failed', completed_at = ?, error = ? WHERE status = 'pending' AND requested_at < ?")
            .run(completedAt, error, before);
    },
    failProcessingBefore: (before, completedAt, error) => {
        getDb().prepare("UPDATE salmon_imports SET status = 'failed', completed_at = ?, error = ? WHERE status = 'processing' AND started_at < ?")
            .run(completedAt, error, before);
    },
    start: (id, startedAt) =>
        Number(getDb().prepare("UPDATE salmon_imports SET status = 'processing', started_at = ? WHERE id = ? AND status = 'pending'").run(startedAt, id).changes) > 0,
    fail: (id, {error, captures}, completedAt) => {
        getDb().prepare("UPDATE salmon_imports SET status = 'failed', completed_at = ?, error = ?, captures = ? WHERE id = ?")
            .run(completedAt, error, JSON.stringify(captures), id);
    },
    succeed: (id, {jobId, playedAt, recordedCount, captures}, completedAt) => {
        getDb().prepare(`
            UPDATE salmon_imports SET status = 'succeeded', completed_at = ?, job_id = ?, played_at = ?, recorded_count = ?, captures = ?, error = NULL
            WHERE id = ?`).run(completedAt, jobId, playedAt, recordedCount, JSON.stringify(captures), id);
    },
};
