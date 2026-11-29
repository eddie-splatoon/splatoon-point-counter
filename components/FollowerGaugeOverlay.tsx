'use client';

import axios from 'axios';
import React, {useCallback, useEffect, useState} from 'react';

import {StreamData} from '../app/api/stream-data/route';
import {SidePanelSettings, getFollowerProgress} from '../lib/sidePanelTypes';

import InkTankGauge from './InkTankGauge';

import type {TwitchData} from '../app/api/twitch/route';

const POLLING_INTERVAL = 2000; // 2秒
const NO_CACHE_HEADERS = {'Cache-Control': 'no-cache', 'Pragma': 'no-cache', 'Expires': '0'};

export type FollowerGaugeLayout = 'landscape' | 'portrait';

// landscape: 配信画面右側のサイドパネル（250x440）の上に置く。portrait: 縦型配信用。5 桁の「12,345 / 50,000」が 1 行に収まる幅
export const FOLLOWER_GAUGE_SIZES: Record<FollowerGaugeLayout, {width: number; height: number}> = {
    landscape: {width: 250, height: 144},
    portrait: {width: 260, height: 440},
};

interface FollowerGaugeOverlayProps {
    layout: FollowerGaugeLayout;
}

/**
 * Twitch のフォロワーゲージ。/follower-gauge-overlay（横長）と /follower-gauge-overlay/vertical（縦型配信用）で共通。
 * Twitch 以外の配信（TikTok など）ではフォロワー数が合わないので、サイドパネルから分けて OBS のシーンごとに置くかを選べるようにしている。
 * 目標はサイドパネルの設定（followerGoal）を使う
 */
const FollowerGaugeOverlay: React.FC<FollowerGaugeOverlayProps> = ({layout}) => {
    const [twitch, setTwitch] = useState<TwitchData | null>(null);
    const [followerGoal, setFollowerGoal] = useState<number | null>(null);
    const [fontFamily, setFontFamily] = useState('');
    const size = FOLLOWER_GAUGE_SIZES[layout];

    const fetchData = useCallback(async () => {
        // 1つの API が落ちていても、取れた値で表示し続ける
        const [twitchRes, settingsRes, streamRes] = await Promise.allSettled([
            axios.get<TwitchData>('/api/twitch', {headers: NO_CACHE_HEADERS}),
            axios.get<SidePanelSettings>('/api/side-panel', {headers: NO_CACHE_HEADERS}),
            axios.get<StreamData>('/api/stream-data', {headers: NO_CACHE_HEADERS}),
        ]);
        if (twitchRes.status === 'fulfilled') setTwitch(twitchRes.value.data);
        if (settingsRes.status === 'fulfilled') setFollowerGoal(settingsRes.value.data.followerGoal);
        if (streamRes.status === 'fulfilled') setFontFamily(streamRes.value.data.fontFamily);
    }, []);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        void fetchData();
        const interval = setInterval(fetchData, POLLING_INTERVAL);
        return () => clearInterval(interval);
    }, [fetchData]);

    // Twitch 連携スクリプトが未起動、または目標が無いときはゲージを出さない
    const progress = twitch && getFollowerProgress(twitch, followerGoal);

    return (
        <div
            // 泡と花火はゲージの中の absolute inset-0 で、このオーバーレイ全体を覆う
            className="relative overflow-hidden flex items-center px-2"
            style={{...size, backgroundColor: 'transparent', fontFamily: fontFamily || 'sans-serif'}}
            data-layout={layout}
        >
            {progress && twitch && <InkTankGauge current={progress.current} target={progress.target} lastFollowAt={twitch.lastFollowAt}/>}
        </div>
    );
};

export default FollowerGaugeOverlay;
