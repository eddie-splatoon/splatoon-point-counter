// 画面スタンプの API（/api/screen-stamp）の応答の型
import {ScreenStampShown} from '@/domain/screenStamp/screenStamp';

export interface ScreenStampData {
    current: ScreenStampShown | null;
    /** 応答したときのサーバーの時計（経過時間をブラウザの時計に置き換えるため） */
    serverTime: number;
}

export type ScreenStampChatResult = 'disabled' | 'none' | 'throttled' | 'shown';
