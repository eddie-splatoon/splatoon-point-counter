// サーモンランのスケジュールを非公式 API から取得してキャッシュする
import {SalmonScheduleProvider} from '@/application/salmon/ports';
import {StateRef} from '@/application/shared/ports';
import {SalmonScheduleData, parseScheduleResults} from '@/domain/salmon/schedule';
import {readLimitedBytes} from '@/infrastructure/http/readLimitedBytes';

// 非公式 API（https://spla3.yuu26.com/）。利用規約に従い、連絡先入りの User-Agent を付け、短時間に大量アクセスしない
const SCHEDULE_URL = 'https://spla3.yuu26.com/api/coop-grouping/schedule';
const TEAM_CONTEST_URL = 'https://spla3.yuu26.com/api/coop-grouping-team-contest/schedule';
const USER_AGENT = 'splatoon-point-counter (+https://github.com/eddie-splatoon/splatoon-point-counter)';
// オーバーレイは2秒ごとに問い合わせるので、外部 API へのアクセスはここで5分に1回までに抑える
export const CACHE_TTL_MS = 5 * 60_000;
// 取得に失敗したら、しばらくは再取得しない（障害中に2秒ごとに叩き続けないように）
export const RETRY_AFTER_FAILURE_MS = 60_000;
// 応答が無いまま待ち続けると、まとめて待っている全リクエストが止まるので打ち切る
export const FETCH_TIMEOUT_MS = 10_000;
// スケジュールは数 KB 程度。異常に大きい応答は、読み込みながら上限を超えた時点で打ち切る
export const MAX_RESPONSE_BYTES = 1_000_000;

export interface ScheduleCache {
    data: SalmonScheduleData | null;
    inflight: Promise<SalmonScheduleData> | null;
    retryAt: number;
}
export const createScheduleCache = (): ScheduleCache => ({data: null, inflight: null, retryAt: 0});

async function fetchJson(url: string): Promise<unknown> {
    const res = await fetch(url, {headers: {'User-Agent': USER_AGENT}, cache: 'no-store', signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)});
    if (!res.ok) throw new Error(`${url} returned ${res.status}`);
    return JSON.parse(new TextDecoder().decode(await readLimitedBytes(res, MAX_RESPONSE_BYTES, url)));
}

async function fetchSchedule(): Promise<SalmonScheduleData> {
    // チームコンテストは開催されていないことが多い補助的な情報なので、取れなくても通常のスケジュールは返す
    const [schedule, teamContest] = await Promise.all([fetchJson(SCHEDULE_URL), fetchJson(TEAM_CONTEST_URL).catch((error) => {
        console.error('Failed to fetch the team contest schedule:', error);
        return null;
    })]);
    const entries = [...parseScheduleResults(schedule, false), ...parseScheduleResults(teamContest, true)];
    if (entries.length === 0) throw new Error('The schedule API returned no usable entries.');
    return {entries, fetchedAt: Date.now()};
}

export function createSplaScheduleClient(cache: StateRef<ScheduleCache>): SalmonScheduleProvider {
    async function get(): Promise<SalmonScheduleData | null> {
        const c = cache.get();
        const expired = !c.data || Date.now() - c.data.fetchedAt >= CACHE_TTL_MS;
        if (expired && Date.now() >= c.retryAt) {
            // 同時に来たリクエストで外部 API を重複して叩かない
            c.inflight ??= fetchSchedule().finally(() => {
                c.inflight = null;
            });
            try {
                c.data = await c.inflight;
            } catch (error) {
                console.error('Failed to fetch the salmon run schedule:', error);
                c.retryAt = Date.now() + RETRY_AFTER_FAILURE_MS;
            }
        }
        return c.data;
    }

    // 1 秒ごとにポーリングされる API が、外部 API の応答（最大 FETCH_TIMEOUT_MS）を待って止まらないようにするため、待たずに返す
    function peek(): SalmonScheduleData | null {
        void get();
        return cache.get().data;
    }

    return {get, peek};
}
