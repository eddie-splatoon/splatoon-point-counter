'use client';

import {useCallback, useEffect, useRef} from 'react';

import {playFortuneSound} from '../lib/fortuneSound';

import {FortuneDrawHandler, useFortuneDraws} from './useFortuneDraws';

// 音を出せるようになるのを待っている間にこれだけ遅れたら、演出とずれるので鳴らさない
const MAX_LATE_MS = 500;

/**
 * シャケみくじの効果音を、演出（/salmon-fortune-overlay）と同じ時刻に鳴らす。
 * 演出のオーバーレイは横長と縦型の両方を開いていて、そちらで鳴らすと二重に聞こえるので、音声専用オーバーレイ（/voice-overlay）だけで使う
 */
export function useFortuneSound(): void {
    const contextRef = useRef<AudioContext | null>(null);

    useEffect(() => () => {
        void contextRef.current?.close();
        contextRef.current = null;
    }, []);

    const handleDraw = useCallback<FortuneDrawHandler>((draw, delayMs, soundVolume) => {
        if (soundVolume <= 0) return;
        const startsAt = Date.now() + delayMs;
        const play = async () => {
            const ctx = (contextRef.current ??= new AudioContext());
            // 通常のブラウザのタブでは、ページを一度クリックするまで止められている（OBS では止められない）
            if (ctx.state === 'suspended') await ctx.resume();
            const waitMs = startsAt - Date.now();
            if (waitMs < -MAX_LATE_MS) return;
            playFortuneSound(ctx, draw.fortune, soundVolume, ctx.currentTime + Math.max(0, waitMs) / 1000);
        };
        play().catch((error) => console.warn('Failed to play salmon fortune sound:', error));
    }, []);

    useFortuneDraws(handleDraw);
}
