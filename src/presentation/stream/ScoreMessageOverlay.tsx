'use client';

import axios from 'axios';
import React, {useState, useEffect} from 'react';

import {StreamData} from '@/application/stream/dto';
import BubbleEffect from '@/presentation/stream/effects/BubbleEffect';
import HeartEffect from '@/presentation/stream/effects/HeartEffect';
import ShootingStarEffect from '@/presentation/stream/effects/ShootingStarEffect';
import SparkleEffect from '@/presentation/stream/effects/SparkleEffect';
import StarEffect from '@/presentation/stream/effects/StarEffect';

import MessageScroller from './MessageScroller';
import RandomTipScroller from './RandomTipScroller';
import ScoreDisplay from './ScoreDisplay';

const POLLING_INTERVAL = 2000; // 2秒

const PORTRAIT_MESSAGE_SCALE = 0.75;

export type ScoreMessageLayout = 'landscape' | 'portrait';

/** 映像の大きさ（shared/overlayPages.ts と合わせる） */
export const SCORE_MESSAGE_SIZES: Record<ScoreMessageLayout, {width: number; height: number}> = {
    landscape: {width: 1450, height: 160},
    portrait: {width: 640, height: 300},
};

/**
 * スコア＆メッセージのオーバーレイの本体。
 * - landscape（`/obs-overlay`、1450x160）: スコア表示・流すメッセージ・ランダム Tips を横に並べ、エフェクトも出す
 * - portrait（`/obs-overlay/vertical`、640x300）: 縦型配信の画面の左下（右下の立ち絵の左）に置く。画面の端から 24px 空けて左寄せで、上の段にスコア表示（ラベルは 1 行。値が長くて幅に収まらなければラベルごと縮める）、
 *   下の段にメッセージと Tips（ロゴなどに重なっても読めるよう暗い帯を敷く。文字は 0.75 倍にし、それでも長い文は 1 行に収まるまで縮める）。
 *   エフェクトは縦型では `/effect-overlay` が画面いっぱいに出すので、ここでは出さない
 */
const ScoreMessageOverlay: React.FC<{layout: ScoreMessageLayout}> = ({layout}) => {
    const [data, setData] = useState<StreamData | null>(null);
    const {width, height} = SCORE_MESSAGE_SIZES[layout];

    useEffect(() => {
        const fetchDataInternal = async () => {
            try {
                const res = await axios.get<StreamData>('/api/stream-data', {
                    headers: {
                        'Cache-Control': 'no-cache',
                        'Pragma': 'no-cache',
                        'Expires': '0',
                    },
                });
                if (res.status === 200) {
                    setData(res.data);
                }
            } catch (error) {
                console.warn('Failed to fetch stream data:', error);
            }
        };

        fetchDataInternal().catch(error => {
            console.warn("Initial data fetch error:", error);
        });
        const interval = setInterval(fetchDataInternal, POLLING_INTERVAL);
        return () => clearInterval(interval);
    }, []);

    if (!data) {
        return <div className="bg-black/70 flex items-center justify-center text-white" style={{width, height}}>Loading
            Overlay...</div>;
    }

    const activePreset = data.messagePresets.find(p => p.name === data.activePresetName);
    const activeMessages = activePreset ? activePreset.messages : [];

    // 縦型は幅が狭いので、メッセージと Tips の文字を小さくする
    const messageScale = layout === 'portrait' ? PORTRAIT_MESSAGE_SCALE : 1;
    const messages = (
        <>
            <MessageScroller
                messages={activeMessages}
                transitionEffect={data.transitionEffect}
                transitionDuration={data.transitionDuration}
                fontSize={Math.round(data.fontSize * messageScale)}
                fitToWidth={layout === 'portrait'}
            />
            <RandomTipScroller
                fontSize={Math.round(36 * messageScale)}
                fitToWidth={layout === 'portrait'}
                intervalSeconds={15}
            />
        </>
    );

    if (layout === 'portrait') {
        return (
            <div
                className="flex flex-col items-start justify-end gap-3 p-6"
                style={{width, height, backgroundColor: 'transparent', fontFamily: data.fontFamily || 'sans-serif'}}
            >
                <ScoreDisplay scoreLabel={data.scoreLabel} scoreValue={data.scoreValue} fontSize={data.fontSize} labelOneLine fitToWidth/>
                {/* 縦型の画面ではロゴや立ち絵の上に重なるので、文字の後ろに帯を敷いて読みやすくする */}
                <div className="flex flex-col justify-center gap-1 w-full px-6 py-3 rounded-2xl bg-black/70 border-2 border-white/20">{messages}</div>
            </div>
        );
    }

    return (
        <div
            className="flex items-center justify-between px-6"
            style={{
                width,
                height,
                backgroundColor: 'transparent',
                fontFamily: data.fontFamily || 'sans-serif',
                position: 'relative', // エフェクトの親要素として機能させる
            }}
        >
            {/* Effect Components */}
            <HeartEffect trigger={data.lastEvent?.name === 'LOVE' ? data.lastEvent.timestamp : undefined}/>
            <StarEffect trigger={data.lastEvent?.name === 'STAR' ? data.lastEvent.timestamp : undefined}/>
            <SparkleEffect trigger={data.lastEvent?.name === 'SPARKLE' ? data.lastEvent.timestamp : undefined}/>
            <BubbleEffect trigger={data.lastEvent?.name === 'BUBBLE' ? data.lastEvent.timestamp : undefined}/>
            <ShootingStarEffect trigger={data.lastEvent?.name === 'SHOOTING_STAR' ? data.lastEvent.timestamp : undefined}/>

            <ScoreDisplay scoreLabel={data.scoreLabel} scoreValue={data.scoreValue} fontSize={data.fontSize}/>

            <div className="flex flex-col justify-center h-full w-full max-w-[1000px]">{messages}</div>
        </div>
    );
};

export default ScoreMessageOverlay;
