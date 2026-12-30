'use client';

import {motion} from 'motion/react';
import React, {useState} from 'react';

import BubbleEffect from '@/presentation/stream/effects/BubbleEffect';
import FireworksEffect from '@/presentation/stream/effects/FireworksEffect';

export type InkTankVariant = 'twitch' | 'tiktok';

interface InkTankGaugeProps {
    current: number;
    target: number;
    lastFollowAt: number | null;
    variant?: InkTankVariant;
}

// インクの色・目標に届いたときの数字の色・見出し。両方のゲージを開いていても見分けられるようにする
const VARIANT_STYLES: Record<InkTankVariant, {ink: string; reached: string; label: string}> = {
    twitch: {ink: '#32E675', reached: '#32E675', label: 'フォロワー目標'},
    tiktok: {ink: '#25F4EE', reached: '#FE2C55', label: 'TikTok フォロワー目標'},
};
const TANK_WIDTH = 64;
const TANK_HEIGHT = 120;

/**
 * インクタンク型のフォロワーゲージ。フォローが来たらインクが波打ち、目標に届いたら花火を出す。
 * 泡と花火は画面（vw / vh）基準で動くため、ゲージではなく最も近い position 指定の祖先（サイドパネル全体）を覆う
 */
const InkTankGauge: React.FC<InkTankGaugeProps> = ({current, target, lastFollowAt, variant = 'twitch'}) => {
    const style = VARIANT_STYLES[variant];
    const ratio = target > 0 ? Math.min(1, Math.max(0, current / target)) : 0;
    const reached = current >= target;

    // 表示した時点の値は演出の対象にしない（オーバーレイを読み込み直すたびに演出が出ないように）
    const [initialFollowAt] = useState(lastFollowAt);
    const newFollowAt = lastFollowAt !== null && lastFollowAt !== initialFollowAt ? lastFollowAt : null;

    // 花火は「フォロワーが増えて、それまでの目標に届いた」ときだけ出す（目標の編集だけでは出さない）。
    // 届くと同時に次の目標に変わること（TikTok の自動の目標。199 / 200 → 200 / 300）があるので、いまの目標ではなく前回の目標と比べる。
    // 前回の値と比べて、レンダー中に state を調整する（React の「props の変化に合わせて state を調整する」パターン）
    const [prev, setPrev] = useState({current, target});
    const [celebration, setCelebration] = useState(0);
    if (prev.current !== current || prev.target !== target) {
        if (prev.current < prev.target && current >= prev.target) setCelebration((n) => n + 1);
        setPrev({current, target});
    }

    return (
        <div className="w-full flex items-center justify-center gap-4 py-3" data-testid="ink-tank-gauge">
            <div
                className="relative overflow-hidden"
                style={{
                    width: TANK_WIDTH,
                    height: TANK_HEIGHT,
                    borderRadius: '18px 18px 24px 24px',
                    border: '4px solid rgba(255, 255, 255, 0.85)',
                    backgroundColor: 'rgba(0, 0, 0, 0.6)',
                    boxShadow: '0 4px 12px rgba(0, 0, 0, 0.5)',
                }}
                role="meter"
                aria-label={style.label}
                aria-valuemin={0}
                aria-valuemax={target}
                aria-valuenow={current}
            >
                <motion.div
                    className="absolute left-0 right-0 bottom-0"
                    style={{backgroundColor: style.ink}}
                    initial={false}
                    animate={{height: `${ratio * 100}%`}}
                    transition={{type: 'spring', stiffness: 60, damping: 14}}
                    data-testid="ink-level"
                    data-ratio={ratio}
                >
                    {/* インクの表面。フォローのたびに key が変わり、大きく波打つ動きを最初から再生する */}
                    <motion.svg
                        key={newFollowAt ?? 'idle'}
                        className="absolute left-0 -top-2"
                        width={TANK_WIDTH * 2}
                        height={10}
                        viewBox="0 0 128 10"
                        initial={{x: 0, scaleY: newFollowAt ? 2.5 : 1}}
                        animate={{x: -TANK_WIDTH, scaleY: 1}}
                        transition={{
                            x: {duration: 3, repeat: Infinity, ease: 'linear'},
                            scaleY: {duration: 2, ease: 'easeOut'},
                        }}
                        aria-hidden
                    >
                        <path d="M0 5 Q16 0 32 5 T64 5 T96 5 T128 5 V10 H0 Z" fill={style.ink}/>
                    </motion.svg>
                </motion.div>
                {/* タンクのつや */}
                <div className="absolute top-2 left-2 w-2 h-16 rounded-full bg-white/30"/>
            </div>

            <div className="text-white drop-shadow-[0_2px_2px_rgba(0,0,0,0.8)]">
                <p className="text-gray-300 whitespace-nowrap" style={{fontSize: '14px'}}>{style.label}</p>
                <p className="font-bold tabular-nums" style={{fontSize: '30px', color: reached ? style.reached : undefined}}>
                    {current.toLocaleString()}
                    <span className="text-gray-300" style={{fontSize: '18px'}}> / {target.toLocaleString()}</span>
                </p>
            </div>

            {/* 下段スロットより手前に出す（スロットは後続の要素なので、z-index が無いと泡が裏に隠れる） */}
            <div className="absolute inset-0 z-50 pointer-events-none">
                <BubbleEffect trigger={newFollowAt}/>
                {/* 達成のたびに作り直して、20 秒の花火を最初から再生する */}
                <FireworksEffect key={celebration} trigger={celebration > 0}/>
            </div>
        </div>
    );
};

export default InkTankGauge;
