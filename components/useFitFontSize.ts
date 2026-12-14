'use client';

import {useLayoutEffect, useRef, useState} from 'react';

// 縁の影などで端が欠けないよう、少しだけ余裕を残す
const FIT_MARGIN = 0.97;

/**
 * 1 行の文字が枠の幅に収まるように、文字の大きさを縮める（縦型配信用の狭い枠で、長いメッセージが折り返して切れないように）。
 * `measureRef` を付けた見えない要素（同じ文字・元の大きさ・折り返さない）の幅を、`containerRef` の幅と比べる。
 * 収まるときと `enabled` が false のときは元の大きさのまま
 */
export function useFitFontSize(text: string, fontSize: number, enabled: boolean) {
    const containerRef = useRef<HTMLDivElement>(null);
    const measureRef = useRef<HTMLSpanElement>(null);
    const [ratio, setRatio] = useState(1);

    useLayoutEffect(() => {
        if (!enabled) return;
        const available = containerRef.current?.clientWidth ?? 0;
        const needed = measureRef.current?.scrollWidth ?? 0;
        // 描いた後の幅でしか決められないので、ここで大きさを変える
        setRatio(available > 0 && needed > available ? (available / needed) * FIT_MARGIN : 1);
    }, [text, fontSize, enabled]);

    return {containerRef, measureRef, fittedFontSize: enabled ? fontSize * ratio : fontSize};
}
