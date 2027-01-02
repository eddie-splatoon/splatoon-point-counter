// Twitch / TikTok のフォロワー数。連携スクリプトが 60 秒ごとに送り直すので、インメモリで持つ（再起動で消えてよい）
import {StateRef} from '@/application/shared/ports';
import {TikTokFollowers, TwitchFollowers} from '@/domain/followers/followers';

import {TikTokData, TwitchData} from './dto';

export const createTwitchData = (): TwitchData => ({followerTotal: null, goal: null, lastFollowAt: null, updatedAt: null, revision: 0});
export const createTikTokData = (): TikTokData => ({followerTotal: null, lastFollowAt: null, updatedAt: null, revision: 0});

export function createFollowersService({twitch, tiktok}: {twitch: StateRef<TwitchData>; tiktok: StateRef<TikTokData>}) {
    function updateTwitch(followers: TwitchFollowers, now = Date.now()): TwitchData {
        twitch.set({...followers, updatedAt: now, revision: twitch.get().revision + 1});
        return twitch.get();
    }

    function updateTikTok(followers: TikTokFollowers, now = Date.now()): TikTokData {
        tiktok.set({...followers, updatedAt: now, revision: tiktok.get().revision + 1});
        return tiktok.get();
    }

    return {getTwitch: twitch.get, updateTwitch, getTikTok: tiktok.get, updateTikTok};
}
