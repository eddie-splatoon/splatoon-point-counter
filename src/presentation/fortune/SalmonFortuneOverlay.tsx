'use client';

import axios from 'axios';
import {motion} from 'motion/react';
import React, {useCallback, useEffect, useRef, useState} from 'react';

import {StreamData} from '@/application/stream/dto';
import {findFortune, FORTUNE_DISPLAY_MS, FORTUNE_SHAKE_MS, FortuneDraw, FortuneId} from '@/domain/fortune/fortune';
import SparkleEffect from '@/presentation/stream/effects/SparkleEffect';

import {FortuneDrawHandler, useFortuneDraws} from './useFortuneDraws';

const FONT_POLLING_INTERVAL = 2000;
const NO_CACHE = {'Cache-Control': 'no-cache', 'Pragma': 'no-cache', 'Expires': '0'};
// 出す・消すアニメーションの時間。次の 1 件が始まる前に消え終わるよう、この分だけ早く消し始める
const EXIT_MS = 400;

const NAVY = '#121A34';
const ORANGE = '#FF7A1A';

export type SalmonFortuneLayout = 'landscape' | 'portrait';

// 横長の帯。OBS で画面の上にも下にも置ける大きさにしている（shared/overlayPages.ts と合わせる）
const LAYOUTS: Record<SalmonFortuneLayout, {width: number; height: number; side: number; box: number; nameSize: number; messageSize: number; labelSize: number}> = {
    landscape: {width: 900, height: 240, side: 190, box: 120, nameSize: 28, messageSize: 34, labelSize: 78},
    portrait: {width: 1000, height: 320, side: 240, box: 168, nameSize: 36, messageSize: 42, labelSize: 104},
};

// 運勢ごとの色（札の地・札の文字・枠）。良いほど暖かい色にする
const THEMES: Record<FortuneId, {card: string; label: string; border: string}> = {
    daikichi: {card: 'linear-gradient(160deg, #FFF3B0, #FFD23F 45%, #F5A300)', label: '#C4122F', border: '#FFD23F'},
    kichi: {card: '#FFF6E3', label: '#E8442E', border: ORANGE},
    chukichi: {card: '#FFF0F5', label: '#DB3F7E', border: '#FF8FB8'},
    shokichi: {card: '#EFFBF3', label: '#16875A', border: '#3CCB8C'},
    suekichi: {card: '#EDF5FF', label: '#2468B8', border: '#66AEF5'},
    kyo: {card: '#DCD7E8', label: '#54427E', border: '#8E7CB8'},
    daikyo: {card: 'linear-gradient(160deg, #3A1E33, #150D18)', label: '#FF5468', border: '#8C2338'},
};

/** みくじ箱（自作の絵。ゲームの画像は使わない）。前面に、金イクラを持った魚の札を貼る */
const FortuneBox: React.FC<{size: number}> = ({size}) => (
    <svg viewBox="0 0 120 150" width={size} height={size * 1.25} aria-hidden="true" style={{position: 'relative', display: 'block'}}>
        <polygon points="14,26 38,12 82,12 106,26 106,132 82,146 38,146 14,132" fill="#C73A1D"/>
        <polygon points="14,26 38,38 38,146 14,132" fill="#A52C14"/>
        <polygon points="106,26 82,38 82,146 106,132" fill="#8E2410"/>
        <polygon points="14,26 38,12 82,12 106,26 82,38 38,38" fill="#F2703F"/>
        <ellipse cx="60" cy="25" rx="12" ry="5" fill="#4A1408"/>
        <rect x="42" y="48" width="36" height="88" rx="4" fill="#FFF6E3"/>
        <g transform="translate(60 72)">
            <path d="M-13 0 C-8 -10 6 -10 11 0 C6 10 -8 10 -13 0 Z" fill={ORANGE}/>
            <path d="M9 0 L16 -7 L16 7 Z" fill={ORANGE}/>
            <circle cx="-6" cy="-2" r="1.8" fill={NAVY}/>
            <path d="M0 -6 C3 -2 3 2 0 6" fill="none" stroke="#FFF6E3" strokeWidth="1.6"/>
        </g>
        <circle cx="60" cy="90" r="5" fill="#FFC928"/>
        <circle cx="58.4" cy="88.4" r="1.5" fill="#FFF3B0"/>
        <text x="60" y="110" fontSize="11" fontWeight="900" fill="#C73A1D" textAnchor="middle">みくじ</text>
        <rect x="50" y="118" width="20" height="3" rx="1.5" fill="#C73A1D"/>
        <rect x="50" y="125" width="20" height="3" rx="1.5" fill="#C73A1D"/>
    </svg>
);

/** 1 件分の演出（箱を振る → 札が出る）。draw ごとに key を変えて作り直す */
const FortuneStage: React.FC<{draw: FortuneDraw; layout: SalmonFortuneLayout}> = ({draw, layout}) => {
    const style = LAYOUTS[layout];
    const theme = THEMES[draw.fortune];
    const {label} = findFortune(draw.fortune);
    const [revealed, setRevealed] = useState(false);
    const [leaving, setLeaving] = useState(false);

    // 消えるアニメーションの完了（AnimatePresence）は待たずに、時刻で進める。OBS で表示していないシーンではアニメーションが止まるので、
    // 完了を待つと、出し終えたものが残って次と重なる
    useEffect(() => {
        const reveal = setTimeout(() => setRevealed(true), FORTUNE_SHAKE_MS);
        const leave = setTimeout(() => setLeaving(true), FORTUNE_DISPLAY_MS - EXIT_MS);
        return () => {
            clearTimeout(reveal);
            clearTimeout(leave);
        };
    }, []);

    const shakeSeconds = FORTUNE_SHAKE_MS / 1000;
    return (
        <motion.div
            data-testid="salmon-fortune"
            data-fortune={revealed ? draw.fortune : undefined}
            className="absolute flex items-center overflow-hidden text-white"
            style={{
                inset: 12,
                borderRadius: 28,
                border: `6px solid ${revealed ? theme.border : ORANGE}`,
                backgroundColor: 'rgba(18, 26, 52, 0.92)',
                boxShadow: revealed && draw.fortune === 'daikichi' ? '0 0 18px rgba(255, 210, 63, 0.9)' : '0 4px 10px rgba(0, 0, 0, 0.45)',
            }}
            initial={{opacity: 0, y: 30, scale: 0.94}}
            animate={leaving ? {opacity: 0, y: 0, scale: 0.94} : {opacity: 1, y: 0, scale: 1}}
            transition={{duration: EXIT_MS / 1000, ease: 'easeOut'}}
        >
            {/* 大凶は、札が出た瞬間に帯の中身を揺らす */}
            <motion.div
                className="flex h-full w-full items-center"
                animate={revealed && draw.fortune === 'daikyo' ? {x: [0, -14, 12, -9, 7, -4, 0]} : {x: 0}}
                transition={{duration: 0.6}}
            >
                <div className="flex h-full shrink-0 items-center justify-center" style={{width: style.side}}>
                    {revealed ? (
                        <motion.div
                            data-testid="salmon-fortune-label"
                            className="flex items-center justify-center font-black"
                            style={{
                                width: style.labelSize * 1.5,
                                height: '86%',
                                borderRadius: 14,
                                background: theme.card,
                                color: theme.label,
                                border: `4px solid ${theme.label}`,
                                writingMode: 'vertical-rl',
                                // 1 文字の「吉」「凶」は大きく出す
                                fontSize: label.length === 1 ? style.labelSize * 1.3 : style.labelSize,
                                lineHeight: 1,
                            }}
                            initial={{scale: 2.2, opacity: 0, rotate: -12}}
                            animate={{scale: [2.2, 0.9, 1.06, 1], opacity: 1, rotate: -3}}
                            transition={{duration: 0.5, ease: 'easeOut'}}
                        >
                            {label}
                        </motion.div>
                    ) : (
                        // 1 往復 0.4 秒で振り（効果音のリズムと同じ）、最後の 0.4 秒は止めて棒を出す
                        <motion.div
                            className="relative"
                            style={{transformOrigin: '50% 80%'}}
                            animate={{rotate: [0, -17, 17, -17, 17, -17, 17, -17, 17, -17, 17, 0, 0], y: [0, -9, 0, -9, 0, -9, 0, -9, 0, -9, 0, 0, 0]}}
                            transition={{
                                duration: shakeSeconds,
                                ease: 'easeInOut',
                                times: [0.2, 0.3, 0.5, 0.7, 0.9, 1.1, 1.3, 1.5, 1.7, 1.9, 2.1, 2.2, 2.6].map((t) => t / 2.6),
                            }}
                        >
                            <motion.div
                                className="absolute"
                                style={{left: '50%', top: '14%', width: style.box * 0.09, height: style.box * 0.6, marginLeft: -style.box * 0.045, borderRadius: 3, backgroundColor: '#F3D9A4', border: '2px solid #A8783A'}}
                                initial={{y: 0}}
                                animate={{y: [0, 0, -style.box * 0.34]}}
                                transition={{duration: shakeSeconds, times: [0, 2.2 / 2.6, 2.35 / 2.6], ease: 'easeOut'}}
                            />
                            <FortuneBox size={style.box}/>
                        </motion.div>
                    )}
                </div>
                <div className="min-w-0 flex-1" style={{paddingRight: 24}}>
                    <p className="flex font-bold" style={{fontSize: style.nameSize, lineHeight: 1.3, color: '#FFE3C2'}}>
                        <span className="truncate" data-testid="salmon-fortune-name">{draw.userName}</span>
                        <span className="shrink-0">さんの今日の運勢は{revealed ? '' : '…'}</span>
                    </p>
                    {revealed ? (
                        <motion.p
                            data-testid="salmon-fortune-message"
                            lang="ja"
                            className="font-bold"
                            // 文節で折り返す（対応していないブラウザでは文字単位）
                            style={{fontSize: style.messageSize, lineHeight: 1.3, marginTop: 6, wordBreak: 'auto-phrase'}}
                            initial={{opacity: 0, x: 24}}
                            animate={{opacity: 1, x: 0}}
                            transition={{duration: 0.35, delay: 0.35}}
                        >
                            {draw.message}
                        </motion.p>
                    ) : (
                        <motion.p
                            className="font-black"
                            style={{fontSize: style.messageSize * 1.3, lineHeight: 1.4, color: ORANGE}}
                            animate={{opacity: [1, 0.45, 1]}}
                            transition={{duration: 0.8, repeat: Infinity}}
                        >
                            シャケみくじ
                        </motion.p>
                    )}
                </div>
            </motion.div>
            <SparkleEffect trigger={revealed && draw.fortune === 'daikichi' ? draw.id : null}/>
        </motion.div>
    );
};

/**
 * シャケみくじのオーバーレイの本体。/salmon-fortune-overlay（900x240）と /salmon-fortune-overlay/vertical（縦型配信用 1000x320）で共通。
 * コメントで引かれたものを、サーバーが決めた時刻（startAt）から 1 件ずつ出す。効果音と読み上げは /voice-overlay から鳴る
 */
const SalmonFortuneOverlay: React.FC<{layout: SalmonFortuneLayout}> = ({layout}) => {
    const {width, height} = LAYOUTS[layout];
    const [current, setCurrent] = useState<FortuneDraw | null>(null);
    const [fontFamily, setFontFamily] = useState('');
    // 始める・消すタイマー（1 件ごと）
    const timersRef = useRef(new Map<number, ReturnType<typeof setTimeout>[]>());

    useEffect(() => {
        const timers = timersRef.current;
        return () => timers.forEach((ids) => ids.forEach(clearTimeout));
    }, []);

    // 出し終えたとき・取り消されたとき（始まる前のものも含む）
    const hide = useCallback((id: number) => {
        timersRef.current.get(id)?.forEach(clearTimeout);
        timersRef.current.delete(id);
        // 次の 1 件に変わっていたら消さない
        setCurrent((shown) => (shown?.id === id ? null : shown));
    }, []);

    const handleDraw = useCallback<FortuneDrawHandler>((draw, delayMs) => {
        timersRef.current.set(draw.id, [
            setTimeout(() => setCurrent(draw), Math.max(0, delayMs)),
            setTimeout(() => hide(draw.id), Math.max(0, delayMs + FORTUNE_DISPLAY_MS)),
        ]);
    }, [hide]);
    useFortuneDraws(handleDraw, hide);

    const fetchFont = useCallback(async () => {
        try {
            const res = await axios.get<StreamData>('/api/stream-data', {headers: NO_CACHE});
            setFontFamily(res.data.fontFamily);
        } catch (error) {
            console.warn('Failed to fetch font setting:', error);
        }
    }, []);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        void fetchFont();
        const interval = setInterval(fetchFont, FONT_POLLING_INTERVAL);
        return () => clearInterval(interval);
    }, [fetchFont]);

    return (
        <div
            data-testid="salmon-fortune-area"
            data-layout={layout}
            className="relative overflow-hidden"
            style={{width, height, backgroundColor: 'transparent', fontFamily: fontFamily || 'sans-serif'}}
        >
            {current && <FortuneStage key={current.id} draw={current} layout={layout}/>}
        </div>
    );
};

export default SalmonFortuneOverlay;
