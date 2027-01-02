import {ClipRepository} from '@/application/clip/ports';
import {ClipRequest, ClipSource, ClipStatus} from '@/domain/clip/clip';

import {getDb} from './connection';

interface ClipRow {
    id: number;
    source: ClipSource;
    status: ClipStatus;
    requested_at: number;
    completed_at: number | null;
    clip_id: string | null;
    edit_url: string | null;
    error: string | null;
}

const toClip = (row: ClipRow): ClipRequest => ({
    id: row.id,
    source: row.source,
    status: row.status,
    requestedAt: row.requested_at,
    completedAt: row.completed_at,
    clipId: row.clip_id,
    editUrl: row.edit_url,
    error: row.error,
});

const find = (id: number): ClipRequest | null => {
    const row = getDb().prepare('SELECT * FROM twitch_clips WHERE id = ?').get(id) as ClipRow | undefined;
    return row ? toClip(row) : null;
};

const COMPLETABLE = "(status = 'pending' OR (status = 'failed' AND error = ?))";

export const clipRepository: ClipRepository = {
    find,
    add(source, requestedAt) {
        const {lastInsertRowid} = getDb().prepare("INSERT INTO twitch_clips (source, status, requested_at) VALUES (?, 'pending', ?)").run(source, requestedAt);
        return find(Number(lastInsertRowid))!;
    },
    listPending: () => (getDb().prepare("SELECT * FROM twitch_clips WHERE status = 'pending' ORDER BY id").all() as unknown as ClipRow[]).map(toClip),
    list: (limit) => (getDb().prepare('SELECT * FROM twitch_clips ORDER BY id DESC LIMIT ?').all(limit) as unknown as ClipRow[]).map(toClip),
    failPendingBefore(before, completedAt, error) {
        getDb().prepare("UPDATE twitch_clips SET status = 'failed', completed_at = ?, error = ? WHERE status = 'pending' AND requested_at < ?")
            .run(completedAt, error, before);
    },
    complete(id, result, completedAt, expiredError) {
        const {changes} = result.status === 'created'
            ? getDb().prepare(`UPDATE twitch_clips SET status = 'created', completed_at = ?, clip_id = ?, edit_url = ?, error = NULL WHERE id = ? AND ${COMPLETABLE}`)
                .run(completedAt, result.clipId, result.editUrl, id, expiredError)
            : getDb().prepare(`UPDATE twitch_clips SET status = 'failed', completed_at = ?, error = ? WHERE id = ? AND ${COMPLETABLE}`)
                .run(completedAt, result.error, id, expiredError);
        return Number(changes) === 0 ? null : find(id);
    },
    remove(id) {
        getDb().prepare('DELETE FROM twitch_clips WHERE id = ?').run(id);
    },
    countCreated: (from, to) =>
        Number((getDb().prepare("SELECT COUNT(*) AS n FROM twitch_clips WHERE status = 'created' AND requested_at >= ? AND requested_at < ?")
            .get(from, to) as {n: number}).n),
};
