// フォロワー数の API（/api/twitch・/api/tiktok）の応答の型。followerTotal が null なら、連携スクリプトから未受信
import {TikTokFollowers, TwitchFollowers} from '@/domain/followers/followers';

export interface TwitchData extends Omit<TwitchFollowers, 'followerTotal'> {
    followerTotal: number | null; // null: tools/twitch-eventsub から未受信
    updatedAt: number | null;
    revision: number; // For forcing re-renders in clients
}

export interface TikTokData extends Omit<TikTokFollowers, 'followerTotal'> {
    followerTotal: number | null; // null: tools/tiktok-live から未受信
    updatedAt: number | null;
    revision: number; // For forcing re-renders in clients
}
