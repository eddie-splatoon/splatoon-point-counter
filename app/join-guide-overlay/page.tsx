/* eslint-disable @next/next/no-img-element -- 配信者が public/join-guide/ に置く画面キャプチャを、next/image の最適化を通さずそのまま表示する */
'use client';

import axios from 'axios';
import {motion} from 'motion/react';
import React, {useCallback, useEffect, useState} from 'react';

import {JOIN_CHANNEL_NAME, JoinQueuePublicView} from '../../lib/joinQueueTypes';
import {StreamData} from '../api/stream-data/route';

const POLLING_INTERVAL = 1000;
const NO_CACHE_HEADERS = {'Cache-Control': 'no-cache', 'Pragma': 'no-cache', 'Expires': '0'};

// 画面キャプチャ（配信者が用意して public/join-guide/ に置く。ほかのプレイヤーの名前が映っていたら塗りつぶしてから置く）
const JOIN_GUIDE_IMAGES = ['/join-guide/step1.png', '/join-guide/step2.png', '/join-guide/step3.png'] as const;

const JOIN_GUIDE_NOTES = [
    'ゲーム内のなまえとプレイが配信に映ります',
    '評価は配信者がみんなに近いところへ合わせます。うまさは気にせずどうぞ',
    '人が多いときは、何回か遊んだら交代します',
    '通知が届かないときは、コメントで教えてください。送り直します',
    'みんなで楽しく遊べるように、暴言やわざと放置するのはやめてね',
    '見るだけでも大歓迎です！',
] as const;

/** 画面キャプチャ。まだ置いていない・読み込めないときは枠だけ出す */
const GuideImage: React.FC<{src: string; alt: string}> = ({src, alt}) => {
    const [failed, setFailed] = useState(false);
    if (failed) {
        return (
            <div className="flex aspect-video w-[480px] flex-none items-center justify-center rounded-xl border-2 border-dashed border-white/30 text-2xl text-white/50">
                画像を準備中
            </div>
        );
    }
    return <img src={src} alt={alt} onError={() => setFailed(true)} className="aspect-video w-[480px] flex-none rounded-xl border-2 border-white/30 object-cover"/>;
};

const Step: React.FC<{number: number; image: string; alt: string; children: React.ReactNode}> = ({number, image, alt, children}) => (
    <li className="flex items-center gap-6 rounded-2xl bg-white/10 p-5">
        <span className="flex h-16 w-16 flex-none items-center justify-center rounded-full bg-[#FF7A1A] text-4xl font-bold text-[#121A34]">{number}</span>
        <div className="min-w-0 flex-1 text-3xl leading-snug">{children}</div>
        <GuideImage src={image} alt={alt}/>
    </li>
);

const Highlight: React.FC<{children: React.ReactNode}> = ({children}) => (
    <span className="mx-1 inline-block rounded-lg bg-yellow-300 px-3 py-0.5 font-bold text-[#121A34]">{children}</span>
);

/**
 * サーモンランの視聴者参加の、合流のしかたの説明（縦型配信用 1080x1920。画面に被せる）。
 * コントロールパネルの配信中の画面の参加のカードの「合流のしかたを出す」で、JOIN_GUIDE_DURATION_MS の間だけ出す（/api/join-queue の guide）
 */
export default function JoinGuideOverlayPage() {
    const [guide, setGuide] = useState<JoinQueuePublicView['guide']>(null);
    const [fontFamily, setFontFamily] = useState('');

    const fetchData = useCallback(async () => {
        // 取れなかったときは直前の表示のまま（フォントが取れなくても説明は出す）
        const [queueRes, streamRes] = await Promise.allSettled([
            axios.get<JoinQueuePublicView>('/api/join-queue', {headers: NO_CACHE_HEADERS}),
            axios.get<StreamData>('/api/stream-data', {headers: NO_CACHE_HEADERS}),
        ]);
        if (queueRes.status === 'fulfilled') setGuide(queueRes.value.data.guide ?? null);
        if (streamRes.status === 'fulfilled') setFontFamily(streamRes.value.data.fontFamily);
    }, []);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        void fetchData();
        const interval = setInterval(fetchData, POLLING_INTERVAL);
        return () => clearInterval(interval);
    }, [fetchData]);

    return (
        <div style={{width: 1080, height: 1920, backgroundColor: 'transparent', fontFamily: fontFamily || 'sans-serif'}}>
            {guide && (
                <motion.section
                    aria-label="合流のしかた"
                    initial={{opacity: 0}}
                    animate={{opacity: 1}}
                    transition={{duration: 0.4}}
                    className="flex h-full flex-col gap-8 bg-[#121A34]/90 px-12 py-16 text-white"
                >
                    <h1 className="text-center text-6xl font-bold">🐟️ サーモンランに参加するには</h1>

                    <div className="rounded-2xl border-4 border-[#FF7A1A] p-6 text-center">
                        <p className="text-4xl font-bold">コメントに <Highlight>!参加</Highlight></p>
                        <p className="mt-3 text-2xl text-white/80">評価も書いてくれると助かります（例: !参加 でんせつ500）</p>
                        <p className="mt-2 text-2xl text-white/80">順番が来たら名前を呼びます</p>
                    </div>

                    <p className="text-center text-2xl text-white/80">1・2 は呼ばれる前に済ませておくとスムーズです</p>

                    <ol aria-label="合流の手順" className="flex flex-col gap-5">
                        <Step number={1} image={JOIN_GUIDE_IMAGES[0]} alt="チャンネルに参加のボタンの場所">
                            メールのタブで右上の <Highlight>＋</Highlight> ボタンを押して「チャンネルに参加」
                        </Step>
                        <Step number={2} image={JOIN_GUIDE_IMAGES[1]} alt="チャンネル名の入力">
                            チャンネル名に<Highlight>{JOIN_CHANNEL_NAME}</Highlight>を入れて参加
                        </Step>
                        <Step number={3} image={JOIN_GUIDE_IMAGES[2]} alt="チャンネルからの合流">
                            順番が来たら通知を送ります。同じタブの {JOIN_CHANNEL_NAME} から合流して、パスワード<Highlight>{guide.password}</Highlight>
                        </Step>
                    </ol>

                    <section aria-label="注意" className="rounded-2xl bg-white/10 p-6">
                        <h2 className="text-3xl font-bold">注意</h2>
                        <ul className="mt-3 list-disc space-y-2 pl-8 text-2xl leading-snug">
                            {JOIN_GUIDE_NOTES.map((note) => <li key={note}>{note}</li>)}
                        </ul>
                    </section>
                </motion.section>
            )}
        </div>
    );
}
