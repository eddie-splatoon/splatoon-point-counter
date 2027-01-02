// ユースケースの組み立て。ルートはここの service を呼ぶ。
// DB は使うときに開くので、next build がこのファイルを読み込んでも DB は作られない
import {createBreakService} from '@/application/break/breakService';
import {createClipService} from '@/application/clip/clipService';
import {createFollowersService} from '@/application/followers/followersService';
import {createFortuneService} from '@/application/fortune/fortuneService';
import {createJoinQueueService} from '@/application/joinQueue/joinQueueService';
import {createSalmonCelebrationService} from '@/application/salmon/celebrationService';
import {createSalmonImportService} from '@/application/salmon/importService';
import {createSalmonRecordService} from '@/application/salmon/recordService';
import {createSalmonReviewService} from '@/application/salmon/reviewService';
import {createWeaponCardService} from '@/application/salmon/weaponCardService';
import {createScreenStampService} from '@/application/screenStamp/screenStampService';
import {createSpeechService} from '@/application/speech/speechService';
import {createCaptionService} from '@/application/stream/captionService';
import {createScoreDisplayService} from '@/application/stream/scoreDisplayService';
import {createStreamService} from '@/application/stream/streamService';
import {createTelopService} from '@/application/telop/telopService';
import {parseStoredFortuneSettings} from '@/domain/fortune/fortune';
import {parseStoredJoinStats} from '@/domain/joinQueue/queue';
import {parseStoredWeaponCard} from '@/domain/salmon/weaponCard';
import {parseStoredScreenStampSettings, parseStoredScreenStampStats} from '@/domain/screenStamp/screenStamp';
import {parseStoredSidePanelSettings} from '@/domain/sidePanel/settings';
import {parseStoredVoiceSettings} from '@/domain/speech/voice';
import {parseStoredScoreDisplay} from '@/domain/stream/scoreDisplay';
import {parseStoredStreamSettings} from '@/domain/stream/settings';
import {parseStoredTelopSettings} from '@/domain/telop/telop';
import {createSplaScheduleClient} from '@/infrastructure/splaSchedule/splaScheduleClient';
import {APP_STATE_KEYS, appStateStore} from '@/infrastructure/sqlite/appState';
import {clipRepository} from '@/infrastructure/sqlite/clipRepository';
import {salmonImportRepository} from '@/infrastructure/sqlite/salmonImportRepository';
import {salmonJobRepository} from '@/infrastructure/sqlite/salmonJobRepository';
import {salmonReviewQuery} from '@/infrastructure/sqlite/salmonReviewQuery';
import {inTransaction} from '@/infrastructure/sqlite/transaction';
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

export const scoreDisplayService = createScoreDisplayService({
    settings: appStateStore(APP_STATE_KEYS.scoreDisplay, parseStoredScoreDisplay),
    jobs: salmonJobRepository,
    schedule: salmonSchedule,
});

export const streamService = createStreamService({
    state: memory.stream,
    settings: appStateStore(APP_STATE_KEYS.streamSettings, parseStoredStreamSettings),
    scoreDisplay: scoreDisplayService,
});

export const salmonCelebrationService = createSalmonCelebrationService({jobs: salmonJobRepository, telop: telopService});

export const salmonImportService = createSalmonImportService({
    imports: salmonImportRepository,
    jobs: salmonJobRepository,
    records: salmonRecordService,
    scoreDisplay: scoreDisplayService,
    celebration: salmonCelebrationService,
    transaction: inTransaction,
});

export const joinQueueService = createJoinQueueService({
    state: memory.joinQueue,
    stats: appStateStore(APP_STATE_KEYS.joinQueueStats, parseStoredJoinStats),
    jobs: salmonJobRepository,
    schedule: salmonSchedule,
    telop: telopService,
});

export const fortuneService = createFortuneService({
    store: memory.salmonFortune,
    settings: appStateStore(APP_STATE_KEYS.salmonFortune, parseStoredFortuneSettings),
    speech: speechService,
    schedule: salmonSchedule,
});

export const screenStampService = createScreenStampService({
    store: memory.screenStamp,
    settings: appStateStore(APP_STATE_KEYS.screenStamp, parseStoredScreenStampSettings),
    stats: appStateStore(APP_STATE_KEYS.screenStampStats, parseStoredScreenStampStats),
});
