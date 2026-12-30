'use client';

import React from 'react';

import {TwitchData} from '@/application/followers/dto';
import {FollowerProgress, getFollowerProgress, getTikTokFollowerProgress} from '@/domain/followers/progress';
import {SidePanelSettings} from '@/domain/sidePanel/settings';
import {usePolledApi} from '@/presentation/api/usePolledApi';

import InkTankGauge, {InkTankVariant} from './InkTankGauge';

const POLLING_INTERVAL = 2000; // 2秒

export type FollowerGaugeLayout = 'landscape' | 'portrait';

// landscape: 配信画面右側のサイドパネル（250x440）の上に置く。portrait: 縦型配信用。5 桁の「12,345 / 50,000」が 1 行に収まる幅
export const FOLLOWER_GAUGE_SIZES: Record<FollowerGaugeLayout, {width: number; height: number}> = {
    landscape: {width: 250, height: 144},
    portrait: {width: 260, height: 440},
};

// フォロワー数を読む API（/api/twitch・/api/tiktok）。ゲージの見た目もこれで変える
type FollowerSource = InkTankVariant;

// 2 つの API に共通の項目。目標（goal）は Twitch だけが返す
type FollowerData = Pick<TwitchData, 'followerTotal' | 'lastFollowAt'> & Partial<Pick<TwitchData, 'goal'>>;

/** ゲージに出す値。まだ出せない（連携スクリプトが未起動・Twitch の目標が無いなど）ときは null */
const getProgress = (source: FollowerSource, data: FollowerData, settings: SidePanelSettings | null): FollowerProgress | null => {
    if (source === 'twitch') return getFollowerProgress({followerTotal: data.followerTotal, goal: data.goal ?? null}, settings?.followerGoal ?? null);
    // 設定を読めるまでは、手入力の目標があるのに自動の目標が出てしまわないように待つ
    return settings && getTikTokFollowerProgress(data.followerTotal, settings.tiktokFollowerGoal);
};

interface FollowerGaugeOverlayProps {
    layout: FollowerGaugeLayout;
    source?: FollowerSource;
}

/**
 * フォロワーゲージ。Twitch 用の /follower-gauge-overlay（横長）・/follower-gauge-overlay/vertical（縦型配信用）と、
 * TikTok 用の /follower-gauge-overlay/tiktok（縦型配信用）で共通。
 * 配信先ごとにフォロワー数が違うので、サイドパネルから分けて OBS のシーンごとにどれを置くかを選べるようにしている。
 * 目標はサイドパネルの設定（followerGoal / tiktokFollowerGoal）を使う
 */
const FollowerGaugeOverlay: React.FC<FollowerGaugeOverlayProps> = ({layout, source = 'twitch'}) => {
    const size = FOLLOWER_GAUGE_SIZES[layout];

    const {data} = usePolledApi([`/api/${source}`, '/api/side-panel', '/api/stream-data'], POLLING_INTERVAL);
    const followers: FollowerData | undefined = data[`/api/${source}`];
    const progress = followers && getProgress(source, followers, data['/api/side-panel'] ?? null);

    return (
        <div
            // 泡と花火はゲージの中の absolute inset-0 で、このオーバーレイ全体を覆う
            className="relative overflow-hidden flex items-center px-2"
            style={{...size, backgroundColor: 'transparent', fontFamily: data['/api/stream-data']?.fontFamily || 'sans-serif'}}
            data-layout={layout}
        >
            {progress && followers && (
                <InkTankGauge current={progress.current} target={progress.target} lastFollowAt={followers.lastFollowAt} variant={source}/>
            )}
        </div>
    );
};

export default FollowerGaugeOverlay;
