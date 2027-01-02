// ユースケースの組み立て。ルートはここの service を呼ぶ。
// DB は使うときに開くので、next build がこのファイルを読み込んでも DB は作られない
import {createBreakService} from '@/application/break/breakService';
import {createClipService} from '@/application/clip/clipService';
import {createFollowersService} from '@/application/followers/followersService';
import {createSalmonRecordService} from '@/application/salmon/recordService';
import {createSalmonReviewService} from '@/application/salmon/reviewService';
import {createWeaponCardService} from '@/application/salmon/weaponCardService';
import {createSpeechService} from '@/application/speech/speechService';
import {createCaptionService} from '@/application/stream/captionService';
import {createTelopService} from '@/application/telop/telopService';
import {parseStoredWeaponCard} from '@/domain/salmon/weaponCard';
import {parseStoredSidePanelSettings} from '@/domain/sidePanel/settings';
import {parseStoredVoiceSettings} from '@/domain/speech/voice';
import {parseStoredTelopSettings} from '@/domain/telop/telop';
import {createSplaScheduleClient} from '@/infrastructure/splaSchedule/splaScheduleClient';
import {APP_STATE_KEYS, appStateStore} from '@/infrastructure/sqlite/appState';
import {clipRepository} from '@/infrastructure/sqlite/clipRepository';
import {salmonJobRepository} from '@/infrastructure/sqlite/salmonJobRepository';
import {salmonReviewQuery} from '@/infrastructure/sqlite/salmonReviewQuery';
import {voicevoxClient} from '@/infrastructure/voicevox/voicevoxClient';

import {memory} from './state';

export const speechService = createSpeechService({
    queue: memory.speechQueue,
    settings: appStateStore(APP_STATE_KEYS.voice, parseStoredVoiceSettings),
    synthesizer: voicevoxClient,
});

export const telopService = createTelopService({
    state: memory.telop,
    settings: appStateStore(APP_STATE_KEYS.telop, parseStoredTelopSettings),
    speech: speechService,
});

export const breakService = createBreakService({store: memory.breakStore, speech: speechService});

export const captionService = createCaptionService({captions: memory.captions});

export const clipService = createClipService({clips: clipRepository});

export const followersService = createFollowersService({twitch: memory.twitch, tiktok: memory.tiktok});

/** サイドパネルの設定（本日のお題を含む）。読み書きだけなので service は作らない */
export const sidePanelSettings = appStateStore(APP_STATE_KEYS.sidePanel, parseStoredSidePanelSettings);

export const salmonSchedule = createSplaScheduleClient(memory.salmonSchedule);

export const salmonRecordService = createSalmonRecordService({jobs: salmonJobRepository});

export const weaponCardService = createWeaponCardService({
    card: appStateStore(APP_STATE_KEYS.weaponCard, parseStoredWeaponCard),
    jobs: salmonJobRepository,
});

export const salmonReviewService = createSalmonReviewService({
    records: salmonRecordService,
    jobs: salmonJobRepository,
    query: salmonReviewQuery,
    weaponCard: weaponCardService,
    clips: clipRepository,
    sidePanel: sidePanelSettings,
});
