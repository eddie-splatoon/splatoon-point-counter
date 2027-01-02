import {SpeakableVoiceSettings, VoiceSpeaker} from '@/domain/speech/voice';

/** 文を音声にするエンジン（VOICEVOX）。つながらない・応答が不正なら例外を投げる */
export interface SpeechSynthesizer {
    /** 話者（キャラクター）とスタイルの一覧 */
    speakers(): Promise<VoiceSpeaker[]>;
    /** 文を音声（wav）にする。速度と音量は設定の値を使う */
    synthesize(text: string, settings: SpeakableVoiceSettings): Promise<ArrayBuffer>;
}
