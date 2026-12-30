import {useState} from 'react';

import {ApiPath, ApiResponses, pollApi} from './client';
import {usePolling} from './usePolling';

interface PolledApi<P extends ApiPath> {
    /** API ごとの最後に取れた応答。まだ取れていないものは無い */
    data: {[K in P]?: ApiResponses[K]};
    /** 最後に問い合わせを終えた時刻（取れなかったときも進む）。最初の問い合わせが終わるまでは 0 */
    polledAt: number;
}

/**
 * いくつかの API を同時に問い合わせ、そろってからまとめて反映する（中身だけ先に出て、フォントが後から変わらないように）。
 * 1 つの API が落ちていても、取れたものは反映し、取れなかったものは直前の値のままにする
 */
export function usePolledApi<P extends ApiPath>(paths: readonly P[], intervalMs: number): PolledApi<P> {
    const [state, setState] = useState<PolledApi<P>>({data: {}, polledAt: 0});

    usePolling(async () => {
        const results = await Promise.allSettled(paths.map((path) => pollApi(path)));
        const fetched = Object.fromEntries(results.flatMap((result, i) => (result.status === 'fulfilled' ? [[paths[i], result.value]] : [])));
        setState((prev) => ({data: {...prev.data, ...fetched}, polledAt: Date.now()}));
    }, intervalMs);

    return state;
}
