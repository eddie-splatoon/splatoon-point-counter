import axios, {AxiosRequestConfig} from 'axios';

import {TikTokData, TwitchData} from '@/application/followers/dto';
import {FortuneData} from '@/application/fortune/dto';
import {JoinQueuePanelView, JoinQueuePublicView} from '@/application/joinQueue/dto';
import {SalmonSessionReview, SalmonSessionWithTotals, SalmonSummary, WeaponCard} from '@/application/salmon/dto';
import {ScreenStampData} from '@/application/screenStamp/dto';
import {SpeechData} from '@/application/speech/dto';
import {CaptionData, StreamData} from '@/application/stream/dto';
import {TelopData} from '@/application/telop/dto';
import {BreakState} from '@/domain/break/break';
import {ClipRequest} from '@/domain/clip/clip';
import {FortuneSettings} from '@/domain/fortune/fortune';
import {SalmonImportRequest} from '@/domain/salmon/importRequest';
import {SalmonScheduleData} from '@/domain/salmon/schedule';
import {ScreenStampSettings, ScreenStampWindowStats} from '@/domain/screenStamp/screenStamp';
import {SidePanelSettings} from '@/domain/sidePanel/settings';
import {VoiceSettings, VoiceSpeaker} from '@/domain/speech/voice';
import {ScoreDisplaySettings} from '@/domain/stream/scoreDisplay';

/** 画面が GET で読む API と、その応答の型。API を足したらここに足す */
export interface ApiResponses {
    '/api/break': BreakState;
    '/api/caption': CaptionData;
    '/api/clip': {clips: ClipRequest[]};
    '/api/join-queue': JoinQueuePublicView;
    '/api/join-queue?view=panel': JoinQueuePanelView;
    '/api/salmon': SalmonSummary;
    [pastSession: `/api/salmon?sessionId=${number}`]: SalmonSummary;
    '/api/salmon/import': {imports?: SalmonImportRequest[]};
    '/api/salmon/review': SalmonSessionReview;
    '/api/salmon/sessions': SalmonSessionWithTotals[];
    '/api/salmon-fortune': FortuneData;
    '/api/salmon-fortune?view=settings': FortuneSettings;
    '/api/salmon-schedule': SalmonScheduleData;
    '/api/score-display': ScoreDisplaySettings;
    '/api/screen-stamp': ScreenStampData;
    '/api/screen-stamp?view=settings': ScreenStampSettings;
    '/api/screen-stamp?view=stats': {windows: ScreenStampWindowStats[]};
    '/api/side-panel': SidePanelSettings;
    '/api/speech': SpeechData;
    '/api/stream-data': StreamData;
    '/api/telop': TelopData;
    '/api/tiktok': TikTokData;
    '/api/twitch': TwitchData;
    '/api/voice': VoiceSettings;
    '/api/voice/speakers': VoiceSpeaker[];
    '/api/weapon-card': WeaponCard;
}

export type ApiPath = keyof ApiResponses;

const NO_CACHE_HEADERS = {'Cache-Control': 'no-cache', 'Pragma': 'no-cache', 'Expires': '0'};

/** API を読む。失敗したら例外を投げる */
export const getApi = async <P extends ApiPath>(path: P, ...config: [AxiosRequestConfig?]): Promise<ApiResponses[P]> =>
    (await axios.get<ApiResponses[P]>(path, ...config)).data;

/** 定期的な問い合わせ用。OBS のブラウザがキャッシュを返さないようにする */
export const pollApi = <P extends ApiPath>(path: P): Promise<ApiResponses[P]> => getApi(path, {headers: NO_CACHE_HEADERS});
