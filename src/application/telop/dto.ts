// 実況テロップの API（/api/telop）の応答の型
import {Telop, TelopPreset} from '@/domain/telop/telop';

export interface TelopData {
    presets: TelopPreset[];
    current: Telop | null; // 最後に出したテロップ。表示するかはオーバーレイが timestamp で決める
    revision: number;
    serverTime: number; // 応答時のサーバー時刻。オーバーレイは経過時間をこれで測る（ブラウザとサーバーの時計がずれていても表示時間を守るため）
}
