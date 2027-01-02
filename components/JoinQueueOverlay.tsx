'use client';

import axios from 'axios';
import React, {useCallback, useEffect, useState} from 'react';

import {JoinQueuePublicView} from '@/application/joinQueue/dto';
import {JOIN_HOW_TO, formatRoomHazard} from '@/domain/joinQueue/messages';

import {StreamData} from '../app/api/stream-data/route';

const POLLING_INTERVAL = 1000;
const NO_CACHE_HEADERS = {'Cache-Control': 'no-cache', 'Pragma': 'no-cache', 'Expires': '0'};

export type JoinQueueLayout = 'landscape' | 'portrait';

/**
 * 置き方ごとの大きさ・文字。portrait（縦型配信用）はスマホで見られるので文字を大きくし、列は少なめに出す。
 * TikTok と同時に配信しているので、portrait では「チャット」を「コメント」と書く
 */
export const JOIN_QUEUE_LAYOUTS = {
    landscape: {
        width: 420, height: 600, maxEntries: 10, where: 'チャット',
        section: 'm-2 rounded-xl border border-white/20 bg-black/70 p-4 text-white',
        title: 'text-2xl', howTo: 'mt-1 text-sm', hazard: 'mt-3 text-base', current: 'mt-3 px-3 py-2 text-lg', list: 'mt-3 space-y-1 text-lg',
    },
    portrait: {
        width: 600, height: 700, maxEntries: 8, where: 'コメント',
        section: 'm-3 rounded-2xl border-2 border-white/20 bg-black/70 p-6 text-white',
        title: 'text-4xl', howTo: 'mt-2 text-xl leading-snug', hazard: 'mt-4 text-2xl', current: 'mt-4 px-4 py-3 text-3xl', list: 'mt-4 space-y-2 text-3xl',
    },
} as const;

/**
 * 視聴者参加型の受付。受付中だけ、書き方・部屋の推定キケン度・いまの人・列（番号・表示名）を出す。
 * 横長（420x600）は Twitch の画面、縦型配信用（600x700）は TikTok の画面に置く。
 * 個人の評価は出さない（配信者の手元だけ）。表示名は React の描画（textContent 相当）で出す
 */
const JoinQueueOverlay: React.FC<{layout: JoinQueueLayout}> = ({layout}) => {
    const style = JOIN_QUEUE_LAYOUTS[layout];
    const [queue, setQueue] = useState<JoinQueuePublicView | null>(null);
    const [fontFamily, setFontFamily] = useState('');

    const fetchData = useCallback(async () => {
        // フォントが取れなくても列は表示し続ける
        const [queueRes, streamRes] = await Promise.allSettled([
            axios.get<JoinQueuePublicView>('/api/join-queue', {headers: NO_CACHE_HEADERS}),
            axios.get<StreamData>('/api/stream-data', {headers: NO_CACHE_HEADERS}),
        ]);
        if (queueRes.status === 'fulfilled') setQueue(queueRes.value.data);
        if (streamRes.status === 'fulfilled') setFontFamily(streamRes.value.data.fontFamily);
    }, []);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        void fetchData();
        const interval = setInterval(fetchData, POLLING_INTERVAL);
        return () => clearInterval(interval);
    }, [fetchData]);

    return (
        <div style={{width: style.width, height: style.height, backgroundColor: 'transparent', fontFamily: fontFamily || 'sans-serif'}}>
            {queue?.open && (
                <section aria-label="参加受付" className={style.section}>
                    <h1 className={`${style.title} font-bold`}>🙋 参加受付中</h1>
                    <p className={`${style.howTo} text-white/80`}>{style.where}に {JOIN_HOW_TO}</p>
                    {queue.hazard && <p className={`${style.hazard} font-bold text-orange-300`}>{formatRoomHazard(queue.hazard)}</p>}
                    {queue.current && (
                        <p className={`${style.current} rounded-lg bg-yellow-400/20`}>
                            いまの人: <span className="font-bold">{queue.current}</span> さん
                        </p>
                    )}
                    {queue.entries.length === 0 ? (
                        <p className={`${style.hazard} text-white/70`}>まだ誰も並んでいません</p>
                    ) : (
                        <ol aria-label="受付の列" className={style.list}>
                            {queue.entries.slice(0, style.maxEntries).map((entry) => (
                                <li key={entry.position} className="truncate">
                                    <span className="mr-2 tabular-nums text-white/70">{entry.position}.</span>{entry.userName} さん
                                </li>
                            ))}
                            {queue.entries.length > style.maxEntries && <li className="text-white/70">ほか {queue.entries.length - style.maxEntries} 人</li>}
                        </ol>
                    )}
                </section>
            )}
        </div>
    );
};

export default JoinQueueOverlay;
