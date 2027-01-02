'use client';

import axios from 'axios';
import {useEffect, useRef} from 'react';

import {FortuneData} from '@/application/fortune/dto';
import {FortuneDraw} from '@/domain/fortune/fortune';

const POLLING_INTERVAL = 500;
// 始まるまでこれより長いものは、まだ渡さない（順番待ちの間に取り消されることがあるため）。問い合わせに 1〜2 回失敗しても間に合う長さにする
export const FORTUNE_HANDOFF_MS = 1500;
const NO_CACHE = {'Cache-Control': 'no-cache', 'Pragma': 'no-cache', 'Expires': '0'};

/** 新しく引かれた 1 件。delayMs は演出を始めるまでの時間（サーバーの時計どうしで測る。過ぎていれば負） */
export type FortuneDrawHandler = (draw: FortuneDraw, delayMs: number, soundVolume: number) => void;

/**
 * シャケみくじを問い合わせ、引かれたものを 1 件につき 1 回だけ onDraw に渡す。
 * 演出のオーバーレイと効果音（音声専用オーバーレイ）が同じ時刻に始められるよう、始まる少し前に渡す。
 * 開いた時点で始まっていたものは渡さない（OBS の再読み込みで途中から演出が出ないように）。
 * 渡したものがサーバーから無くなったら（出し終えた・BAN やコメントの削除で取り消された）onGone に ID を渡す
 */
export function useFortuneDraws(onDraw: FortuneDrawHandler, onGone?: (id: number) => void): void {
    const handlersRef = useRef({onDraw, onGone});
    useEffect(() => {
        handlersRef.current = {onDraw, onGone};
    }, [onDraw, onGone]);

    useEffect(() => {
        // 渡した（または開いた時点で始まっていた）ID。null は初回の取得前
        let seen: Set<number> | null = null;
        let stopped = false;
        const poll = async () => {
            try {
                const {draws, soundVolume, serverTime} = (await axios.get<FortuneData>('/api/salmon-fortune', {headers: NO_CACHE})).data;
                if (stopped) return;
                seen ??= new Set(draws.filter((draw) => draw.startAt <= serverTime).map((draw) => draw.id));
                for (const id of seen) {
                    if (draws.some((draw) => draw.id === id)) continue;
                    seen.delete(id);
                    handlersRef.current.onGone?.(id);
                }
                for (const draw of draws) {
                    if (seen.has(draw.id) || draw.startAt - serverTime > FORTUNE_HANDOFF_MS) continue;
                    seen.add(draw.id);
                    handlersRef.current.onDraw(draw, draw.startAt - serverTime, soundVolume);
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
