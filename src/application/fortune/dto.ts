// シャケみくじの API（/api/salmon-fortune）の応答の型
import {FortuneDraw} from '@/domain/fortune/fortune';

/** オーバーレイ用。draws は、いま出ているものと順番待ち（古い順） */
export interface FortuneData {
    draws: FortuneDraw[];
    soundVolume: number;
    serverTime: number;
}

/** queued: 引けた / throttled: 同じ人の連投 / busy: 順番待ちがいっぱい / disabled: 設定で無効 */
export type FortuneDrawResult = 'queued' | 'throttled' | 'busy' | 'disabled';
