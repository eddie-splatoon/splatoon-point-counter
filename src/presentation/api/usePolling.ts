import {useEffect, useRef} from 'react';

/**
 * 表示したときに 1 回、そのあと intervalMs ごとに poll を呼ぶ（intervalMs が無ければ最初の 1 回だけ）。
 * いつも最新の poll を呼ぶので、useCallback で包まなくてよい。失敗したときの扱いは poll の中で決める（例外を外に出さない）
 */
export function usePolling(poll: () => Promise<void>, intervalMs?: number): void {
    const pollRef = useRef(poll);
    useEffect(() => {
        pollRef.current = poll;
    });

    useEffect(() => {
        void pollRef.current();
        if (!intervalMs) return;
        const timer = setInterval(() => void pollRef.current(), intervalMs);
        return () => clearInterval(timer);
    }, [intervalMs]);
}
