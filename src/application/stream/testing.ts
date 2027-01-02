// テスト専用。アプリのコードからは使わない
import {DEFAULT_SCORE_DISPLAY} from '@/domain/stream/scoreDisplay';
import {DEFAULT_STREAM_SETTINGS} from '@/domain/stream/settings';

import {StreamData} from './dto';

/** 何も保存していないときの /api/stream-data の応答 */
export const getInitialStreamData = (): StreamData => ({
    ...DEFAULT_STREAM_SETTINGS,
    scoreLabel: DEFAULT_SCORE_DISPLAY.scoreLabel,
    scoreValue: DEFAULT_SCORE_DISPLAY.scoreValue,
    lastEvent: null,
    revision: 0,
    settingsStored: false,
});
