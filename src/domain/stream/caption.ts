// 字幕（文字起こし）の型と定数

// 保持する字幕行の最大数
export const MAX_CAPTION_LINES = 5;
// 1行あたりの最大文字数（超過分は切り詰める）
export const MAX_CAPTION_LENGTH = 200;

export interface CaptionLine {
    id: number;
    text: string;
    timestamp: number;
}
