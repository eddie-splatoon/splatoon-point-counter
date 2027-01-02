// 取り込みスクリプトが送る結果（PATCH /api/salmon/import の本文）の型と検証
import {CAPTURE_FILE_PATTERN, MAX_CAPTURES, MAX_IMPORT_JOBS, MAX_PLAYED_AT_LENGTH, MAX_SALMON_IMPORT_ERROR_LENGTH} from './importRequest';
import {NewSalmonJob, parseJob} from './job';
import {SalmonJobDetails, parseJobDetails} from './jobDetails';

/** イカリング3から読み取ったバイトと、その日時・詳細（詳細を読まなかったときは null） */
export interface ImportedJob {
    job: NewSalmonJob;
    playedAt: string;
    details: SalmonJobDetails | null;
}

export type SalmonImportResult =
    | {status: 'processing'}
    | {status: 'succeeded'; jobs: ImportedJob[]; captures: string[]}
    | {status: 'failed'; error: string; captures: string[]};

const parseCaptures = (value: unknown): string[] | null =>
    Array.isArray(value) && value.length <= MAX_CAPTURES && value.every((c) => typeof c === 'string' && CAPTURE_FILE_PATTERN.test(c))
        ? value as string[]
        : null;

const parseImportedJob = (value: unknown): ImportedJob | string => {
    const {job, playedAt, details = null} = (value ?? {}) as Record<string, unknown>;
    const parsedJob = parseJob(job);
    if (typeof parsedJob === 'string') return parsedJob;
    if (typeof playedAt !== 'string' || playedAt.trim() === '' || playedAt.length > MAX_PLAYED_AT_LENGTH) {
        return `playedAt must be a non-empty string up to ${MAX_PLAYED_AT_LENGTH} characters.`;
    }
    // details は後から追加した項目なので省略可（以前のスクリプトから送られても記録できるように）。
    // 詳細は「おまけ」なので、OCR の読み間違い・未知のオオモノなどで不正なら詳細だけ捨てて、金イクラなどは記録する
    const parsedDetails = details === null ? null : parseJobDetails(details);
    return {job: parsedJob, playedAt: playedAt.trim(), details: typeof parsedDetails === 'string' ? null : parsedDetails};
};

/** PATCH /api/salmon/import の本文を検証する。不正ならエラーメッセージ */
export function parseImportResult(body: unknown): {id: number; result: SalmonImportResult} | string {
    const {id, status, jobs, captures = [], error} = (body ?? {}) as Record<string, unknown>;
    if (typeof id !== 'number' || !Number.isInteger(id) || id <= 0) return 'id must be a positive integer.';
    if (status === 'processing') return {id, result: {status}};
    const parsedCaptures = parseCaptures(captures);
    if (!parsedCaptures) return `captures must be an array of up to ${MAX_CAPTURES} PNG file names.`;
    if (status === 'succeeded') {
        if (!Array.isArray(jobs) || jobs.length === 0 || jobs.length > MAX_IMPORT_JOBS) {
            return `jobs must be an array of 1-${MAX_IMPORT_JOBS} jobs (oldest first).`;
        }
        const parsedJobs: ImportedJob[] = [];
        for (const value of jobs) {
            const parsed = parseImportedJob(value);
            if (typeof parsed === 'string') return parsed;
            parsedJobs.push(parsed);
        }
        return {id, result: {status, jobs: parsedJobs, captures: parsedCaptures}};
    }
    if (status === 'failed') {
        if (typeof error !== 'string' || error.trim() === '') return 'error must be a non-empty string.';
        return {id, result: {status, error: Array.from(error.trim()).slice(0, MAX_SALMON_IMPORT_ERROR_LENGTH).join(''), captures: parsedCaptures}};
    }
    return "status must be 'processing', 'succeeded' or 'failed'.";
}
