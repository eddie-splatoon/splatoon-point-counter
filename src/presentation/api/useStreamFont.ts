import {useState} from 'react';

import {pollApi} from './client';
import {usePolling} from './usePolling';

const FONT_POLLING_INTERVAL = 2000;

/** 共通設定のフォント（CSS の font-family）。取れなければ直前のフォントのまま（初回なら sans-serif）で表示を続ける */
export function useStreamFont(intervalMs: number = FONT_POLLING_INTERVAL): string {
    const [fontFamily, setFontFamily] = useState('');

    usePolling(async () => {
        try {
            setFontFamily((await pollApi('/api/stream-data')).fontFamily);
        } catch (error) {
            console.warn('Failed to fetch font setting:', error);
        }
    }, intervalMs);

    return fontFamily || 'sans-serif';
}
