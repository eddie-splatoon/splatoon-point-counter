'use client';

import axios from 'axios';
import React, {useEffect, useRef, useState} from 'react';

import {StreamData} from '@/application/stream/dto';
import BubbleEffect from '@/presentation/stream/effects/BubbleEffect';
import FireworksEffect from '@/presentation/stream/effects/FireworksEffect';
import HeartEffect from '@/presentation/stream/effects/HeartEffect';
import ShootingStarEffect from '@/presentation/stream/effects/ShootingStarEffect';
import SparkleEffect from '@/presentation/stream/effects/SparkleEffect';
import StarEffect from '@/presentation/stream/effects/StarEffect';

const POLLING_INTERVAL = 1000;

type LastEvent = StreamData['lastEvent'];

/**
 * エフェクトだけを出すオーバーレイ（縦型配信用。エフェクトは画面の大きさ（vw / vh）に合わせて広がるので、どの大きさでも使える）。
 * `/api/stream-data` の `lastEvent` が変わったら出す。開いた時点で出ていたものは出さない（OBS の再読み込みで演出が出ないように）
 */
const EffectOverlay: React.FC = () => {
    const [event, setEvent] = useState<LastEvent>(null);
    // 開いた時点の lastEvent（これは出さない）。undefined はまだ読み込んでいない
    const initialRef = useRef<LastEvent | undefined>(undefined);

    useEffect(() => {
        const fetchEvent = async () => {
            try {
                const res = await axios.get<StreamData>('/api/stream-data', {headers: {'Cache-Control': 'no-cache'}});
                const latest = res.data.lastEvent;
                if (initialRef.current === undefined) {
                    initialRef.current = latest;
                    return;
                }
                if (latest && latest.timestamp !== initialRef.current?.timestamp) setEvent(latest);
            } catch (error) {
                console.warn('Failed to fetch stream data:', error);
            }
        };
        void fetchEvent();
        const interval = setInterval(fetchEvent, POLLING_INTERVAL);
        return () => clearInterval(interval);
    }, []);

    const triggerOf = (name: string) => (event?.name === name ? event.timestamp : undefined);

    return (
        <div className="relative w-screen h-screen overflow-hidden" style={{backgroundColor: 'transparent'}}>
            <HeartEffect trigger={triggerOf('LOVE')}/>
            <StarEffect trigger={triggerOf('STAR')}/>
            <SparkleEffect trigger={triggerOf('SPARKLE')}/>
            <BubbleEffect trigger={triggerOf('BUBBLE')}/>
            <ShootingStarEffect trigger={triggerOf('SHOOTING_STAR')}/>
            {/* 花火は 20 秒で自分で消える。出すたびに key で作り直して再生する */}
            {event?.name === 'FIREWORKS' && <FireworksEffect key={event.timestamp} trigger/>}
        </div>
    );
};

export default EffectOverlay;
