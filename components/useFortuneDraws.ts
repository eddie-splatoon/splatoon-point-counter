'use client';

import axios from 'axios';
import {useEffect, useRef} from 'react';

import {FortuneData, FortuneDraw} from '../lib/salmonFortuneTypes';

const POLLING_INTERVAL = 500;
const NO_CACHE = {'Cache-Control': 'no-cache', 'Pragma': 'no-cache', 'Expires': '0'};

/** 新しく引かれた 1 件。delayMs は演出を始めるまでの時間（サーバーの時計どうしで測る。過ぎていれば負） */
export type FortuneDrawHandler = (draw: FortuneDraw, delayMs: number, soundVolume: number) => void;

/**
 * シャケみくじを問い合わせ、新しく引かれたもの（順番待ちを含む）を 1 件につき 1 回だけ onDraw に渡す。
 * 演出のオーバーレイと効果音（音声専用オーバーレイ）が同じ時刻に始められるよう、始まる少し前に渡す。
 * 開いた時点で始まっていたものは渡さない（OBS の再読み込みで途中から演出が出ないように）
 */
export function useFortuneDraws(onDraw: FortuneDrawHandler): void {
    const onDrawRef = useRef(onDraw);
    useEffect(() => {
        onDrawRef.current = onDraw;
    }, [onDraw]);

    useEffect(() => {
        // 渡した（または開いた時点で始まっていた）ID。null は初回の取得前
        let seen: Set<number> | null = null;
        let stopped = false;
        const poll = async () => {
            try {
                const {draws, soundVolume, serverTime} = (await axios.get<FortuneData>('/api/salmon-fortune', {headers: NO_CACHE})).data;
                if (stopped) return;
                seen ??= new Set(draws.filter((draw) => draw.startAt <= serverTime).map((draw) => draw.id));
                for (const draw of draws) {
                    if (seen.has(draw.id)) continue;
                    seen.add(draw.id);
                    onDrawRef.current(draw, draw.startAt - serverTime, soundVolume);
                }
            } catch (error) {
                console.warn('Failed to fetch salmon fortune:', error);
            }
        };
        void poll();
        const interval = setInterval(poll, POLLING_INTERVAL);
        return () => {
            stopped = true;
            clearInterval(interval);
        };
    }, []);
}
