/* eslint-disable @next/next/no-img-element -- 配信者が public/join-guide/ に置く画面キャプチャを、next/image の最適化を通さずそのまま表示する */
'use client';

import axios from 'axios';
import {motion} from 'motion/react';
import React, {useCallback, useEffect, useState} from 'react';

import {JoinQueuePublicView} from '@/application/joinQueue/dto';
import {StreamData} from '@/application/stream/dto';
import {JOIN_CHANNEL_NAME, JOIN_HOST_NAME} from '@/domain/joinQueue/guide';


const POLLING_INTERVAL = 1000;
const NO_CACHE_HEADERS = {'Cache-Control': 'no-cache', 'Pragma': 'no-cache', 'Expires': '0'};

// 画面キャプチャ（ほかのプレイヤーの名前は塗りつぶしてある。差し替えるときも塗りつぶしてから置く）
const JOIN_GUIDE_IMAGES = ['/join-guide/step1.png', '/join-guide/step2.png', '/join-guide/step3.png'] as const;

const JOIN_GUIDE_NOTES = [
    'ゲーム内のなまえとプレイが配信に映ります',
    '評価は配信者がみんなに近いところへ合わせます。うまさは気にせずどうぞ',
    '人が多いときは、何回か遊んだら交代します',
    '通知が届かないときは、コメントで教えてください。送り直します',
    'みんなで楽しく遊べるように、暴言やわざと放置するのはやめてね',
    '見るだけでも大歓迎です！',
] as const;

/** 画面キャプチャに重ねる注釈。位置・大きさは画像に対する % */
interface GuideMark {
    left: number;
    top: number;
    width: number;
    height: number;
    label: string;
    // 吹き出しを枠の下（既定）か上に出す
    labelAbove?: boolean;
}

/** 画面キャプチャと注釈。まだ置いていない・読み込めないときは枠だけ出す */
const GuideImage: React.FC<{src: string; alt: string; marks?: GuideMark[]}> = ({src, alt, marks = []}) => {
    const [failed, setFailed] = useState(false);
    if (failed) {
        return (
            <div className="flex aspect-video w-[540px] flex-none items-center justify-center rounded-xl border-2 border-dashed border-white/30 text-2xl text-white/50">
                画像を準備中
            </div>
        );
    }
    return (
        <div className="relative aspect-video w-[540px] flex-none">
            <img src={src} alt={alt} onError={() => setFailed(true)} className="h-full w-full rounded-xl border-2 border-white/30 object-cover"/>
            {marks.map((mark) => (
                <div
                    key={mark.label}
                    className="absolute rounded-xl border-4 border-yellow-300 shadow-[0_0_12px_rgba(253,224,71,0.9)]"
                    style={{left: `${mark.left}%`, top: `${mark.top}%`, width: `${mark.width}%`, height: `${mark.height}%`}}
                >
                    <span
                        className={`absolute right-0 whitespace-nowrap rounded-lg bg-yellow-300 px-2 py-0.5 text-lg font-bold text-[#121A34] ${mark.labelAbove ? 'bottom-full mb-1' : 'top-full mt-1'}`}
                    >
                        {mark.label}
                    </span>
                </div>
            ))}
        </div>
    );
};

const Step: React.FC<{number: number; image: string; alt: string; marks?: GuideMark[]; children: React.ReactNode}> = ({number, image, alt, marks, children}) => (
    <li className="flex items-center gap-5 rounded-2xl bg-white/10 p-5">
        <span className="flex h-14 w-14 flex-none items-center justify-center rounded-full bg-[#FF7A1A] text-4xl font-bold text-[#121A34]">{number}</span>
        <div className="min-w-0 flex-1 text-[28px] leading-snug">{children}</div>
        <GuideImage src={image} alt={alt} marks={marks}/>
    </li>
);

// 1 枚目: 右上の「＋ チャンネルに参加する」と、通知リストのタブ（✉）
const STEP1_MARKS: GuideMark[] = [
    {left: 72.5, top: 3.5, width: 25, height: 11, label: '＋ボタンでここ'},
    {left: 19, top: 16.5, width: 5.5, height: 9, label: '通知リスト'},
];
// 3 枚目: 配信者の行（配信者が部屋を作ると「合流可能」と出る）
const STEP3_MARKS: GuideMark[] = [
    {left: 2.5, top: 27.5, width: 38, height: 13, label: '「合流可能」と出たらここ'},
];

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
                    className="flex h-full flex-col gap-6 bg-[#121A34]/90 px-10 py-12 text-white"
                >
                    <h1 className="text-center text-6xl font-bold">🐟️ サーモンランに参加するには</h1>

                    <div className="rounded-2xl border-4 border-[#FF7A1A] p-6 text-center">
                        <p className="text-4xl font-bold">コメントに <Highlight>!参加</Highlight></p>
                        <p className="mt-3 text-2xl text-white/80">評価も書いてくれると助かります（例: !参加 でんせつ500）</p>
                        <p className="mt-2 text-2xl text-white/80">順番が来たら名前を呼びます</p>
                    </div>

                    <p className="text-center text-2xl text-white/80">1・2 は呼ばれる前に済ませておくとスムーズです</p>

                    <ol aria-label="合流の手順" className="flex flex-col gap-5">
                        <Step number={1} image={JOIN_GUIDE_IMAGES[0]} alt="チャンネルに参加のボタンの場所" marks={STEP1_MARKS}>
                            ロビーメニューの通知リスト（✉）で <Highlight>＋</Highlight> ボタン →「チャンネルに参加する」
                        </Step>
                        <Step number={2} image={JOIN_GUIDE_IMAGES[1]} alt="チャンネル名の入力">
                            チャンネル名に<Highlight>{JOIN_CHANNEL_NAME}</Highlight>を入れて「参加する！」
                        </Step>
                        <Step number={3} image={JOIN_GUIDE_IMAGES[2]} alt="チャンネルからの合流" marks={STEP3_MARKS}>
                            順番が来たら部屋を作って通知を送ります。通知リストの<Highlight>{JOIN_HOST_NAME}</Highlight>が「合流可能」になったら合流して、パスワード<Highlight>{guide.password}</Highlight>
                        </Step>
                    </ol>

                    <section aria-label="注意" className="rounded-2xl bg-white/10 px-6 py-5">
                        <h2 className="text-3xl font-bold">注意</h2>
                        <ul className="mt-2 list-disc space-y-1 pl-8 text-2xl leading-snug">
                            {JOIN_GUIDE_NOTES.map((note) => <li key={note}>{note}</li>)}
                        </ul>
                    </section>
                </motion.section>
            )}
        </div>
    );
}
