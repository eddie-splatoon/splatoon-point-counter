import {BreakStore, createBreakStore} from '@/application/break/breakService';
import {TikTokData, TwitchData} from '@/application/followers/dto';
import {createTikTokData, createTwitchData} from '@/application/followers/followersService';
import {FortuneStore, createFortuneStore} from '@/application/fortune/fortuneService';
import {JoinQueueState, createJoinQueueState} from '@/application/joinQueue/joinQueueService';
import {ScreenStampStore, createScreenStampStore} from '@/application/screenStamp/screenStampService';
import {SpeechQueue, createSpeechQueue} from '@/application/speech/speechService';
import {createCaptionData} from '@/application/stream/captionService';
import {CaptionData} from '@/application/stream/dto';
import {StreamState, createStreamState} from '@/application/stream/streamService';
import {TelopState, createTelopState} from '@/application/telop/telopService';
import {globalState} from '@/infrastructure/memory/globalState';
import {ScheduleCache, createScheduleCache} from '@/infrastructure/splaSchedule/splaScheduleClient';

/** メモリの状態（再起動で消えてよいもの）のすべて。ルートをまたいで共有する */
export const memory = {
    breakStore: globalState<BreakStore>('__breakState', createBreakStore),
    captions: globalState<CaptionData>('__captionData', createCaptionData),
    joinQueue: globalState<JoinQueueState>('__joinQueueState', createJoinQueueState),
    salmonFortune: globalState<FortuneStore>('__salmonFortune', createFortuneStore),
    salmonSchedule: globalState<ScheduleCache>('__salmonSchedule', createScheduleCache),
    screenStamp: globalState<ScreenStampStore>('__screenStamp', createScreenStampStore),
    speechQueue: globalState<SpeechQueue>('__speechQueue', createSpeechQueue),
    stream: globalState<StreamState>('__streamState', createStreamState),
    telop: globalState<TelopState>('__telopState', createTelopState),
    tiktok: globalState<TikTokData>('__tiktokData', createTikTokData),
    twitch: globalState<TwitchData>('__twitchData', createTwitchData),
};
