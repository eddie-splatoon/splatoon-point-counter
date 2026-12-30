// 配信画面の API（/api/stream-data・/api/caption）の応答の型
import {CaptionLine} from '@/domain/stream/caption';
import {StreamSettings} from '@/domain/stream/settings';

export interface CaptionData {
    lines: CaptionLine[];
    revision: number; // For forcing re-renders in clients
}

export interface StreamData extends StreamSettings {
    // スコア表示は、リザルトの取り込みで自動で書き換えるため、設定とは別に保存している（scoreDisplayService）。GET で合わせて返す
    scoreLabel: string;
    scoreValue: string;
    // エフェクト。出したときだけのものなのでメモリだけに持つ
    lastEvent: {
        name: string;
        timestamp: number;
    } | null;
    revision: number; // For forcing re-renders in clients
    // 設定が SQLite に保存済みか（コントロールパネルが、以前の localStorage の設定を 1 回だけ移すときに使う）
    settingsStored: boolean;
}
