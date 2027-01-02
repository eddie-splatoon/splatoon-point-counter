// 配信画面の API（/api/caption など）の応答の型
import {CaptionLine} from '@/domain/stream/caption';

export interface CaptionData {
    lines: CaptionLine[];
    revision: number; // For forcing re-renders in clients
}
