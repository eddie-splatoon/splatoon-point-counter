// 読み上げの API（/api/speech）の応答の型
import {SpeechItem} from '@/domain/speech/voice';

export interface SpeechData {
    items: SpeechItem[];
    serverTime: number;
}
