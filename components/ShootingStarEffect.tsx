'use client';

import {motion} from 'motion/react';
import React, {useEffect, useRef, useState} from 'react';

// 流れ星 1 本（位置・大きさは、出したときの画面の大きさから px で決める）
interface Meteor {
    id: number;
    left: number; // 流れ始めの位置 (px)
    top: number; // 流れ始めの位置 (px)
    dx: number; // 流れる距離 (px)
    dy: number;
    angle: number; // 水平から下への傾き (度)
    length: number; // 尾の長さ (px)
    thickness: number; // 尾の太さ (px)
    delay: number; // 流れ始めるまで (秒)
    duration: number; // 流れている時間 (秒)
}

interface ShootingStarEffectProps {
    trigger: number | null | undefined; // イベントのタイムスタンプ
}

// 1 回に流す本数
export const METEOR_COUNT = 8;
// 同時に流す本数の上限（2 回分）。1 個ずつ届くギフトを連打されても、流れ星が積み上がり続けないように
export const MAX_METEORS = METEOR_COUNT * 2;
// 傾きの上限（度）。縦型・16:9 の画面ではこの角度で、右上から左下へ流す
const MAX_ANGLE_DEG = 30;
// 流し始めをずらす幅（秒）。最後の 1 本が流れ終わるまで、全体で 4 秒ほど
const STAGGER_SECONDS = 2.4;

/**
 * 画面の大きさに合わせて傾きを決める。横に細長い画面（`/obs-overlay` は 1450x160）では、30° だとすぐ下に抜けてしまうので、
 * 対角線の傾きの 1.5 倍（1450x160 なら約 9°）までにする
 */
export const meteorAngle = (width: number, height: number): number =>
    Math.min(MAX_ANGLE_DEG, (Math.atan2(height, width) * 180 / Math.PI) * 1.5);

/**
 * 流れ星のエフェクト（TikTok のギフトなど）。光る頭とグラデーションの尾を持つ流れ星を、出し始めをずらして何本か右上から左下へ流す。
 * 出したときの画面（OBS のブラウザソース）の大きさから、傾き・距離・大きさを決めるので、
 * 縦型（`/effect-overlay` の 1080x1920）でも横に細長い帯（`/obs-overlay` の 1450x160）でも画面の中を横切る
 */
const ShootingStarEffect: React.FC<ShootingStarEffectProps> = ({trigger}) => {
    const [meteors, setMeteors] = useState<Meteor[]>([]);
    const lastTriggerRef = useRef(trigger);
    const nextIdRef = useRef(0);

    useEffect(() => {
        if (trigger && trigger !== lastTriggerRef.current) {
            lastTriggerRef.current = trigger;
            const width = window.innerWidth;
            const height = window.innerHeight;
            const longSide = Math.max(width, height);
            const angle = meteorAngle(width, height);
            const rad = angle * Math.PI / 180;
            const newMeteors: Meteor[] = [];
            for (let i = 0; i < METEOR_COUNT; i++) {
                const distance = longSide * (Math.random() * 0.2 + 0.6); // 長い辺の 6〜8 割
                newMeteors.push({
                    id: nextIdRef.current++,
                    left: width * (Math.random() * 0.6 + 0.4), // 右寄り（幅の 4〜10 割）から
                    top: height * (Math.random() * 0.5 - 0.1), // 上のほう（高さの -1〜4 割）から
                    dx: -distance * Math.cos(rad),
                    dy: distance * Math.sin(rad),
                    angle,
                    length: longSide * (Math.random() * 0.1 + 0.2), // 長い辺の 2〜3 割
                    thickness: (longSide / 1920) * (Math.random() * 3 + 4), // 1920px の画面で 4〜7px
                    delay: (i * STAGGER_SECONDS) / METEOR_COUNT + Math.random() * 0.2,
                    duration: Math.random() * 0.5 + 1.2, // 1.2〜1.7 秒
                });
            }
            // 上限を超えるときは、流れている分が消えるまで新しく流さない
            setMeteors(prev => (prev.length + newMeteors.length > MAX_METEORS ? prev : [...prev, ...newMeteors]));
        }
    }, [trigger]);

    const removeMeteor = (id: number) => {
        setMeteors(prev => prev.filter(m => m.id !== id));
    };

    return (
        <div className="absolute top-0 left-0 w-full h-full pointer-events-none overflow-hidden">
            {meteors.map((meteor) => (
                <motion.div
                    key={meteor.id}
                    data-testid="shooting-star"
                    initial={{x: 0, y: 0, opacity: 0}}
                    animate={{x: meteor.dx, y: meteor.dy, opacity: [0, 1, 1, 0]}}
                    transition={{
                        duration: meteor.duration,
                        delay: meteor.delay,
                        ease: 'linear',
                        opacity: {duration: meteor.duration, delay: meteor.delay, times: [0, 0.1, 0.6, 1]},
                    }}
                    onAnimationComplete={() => removeMeteor(meteor.id)}
                    style={{
                        position: 'absolute',
                        left: meteor.left,
                        top: meteor.top,
                        width: meteor.length,
                        height: meteor.thickness,
                        // 頭（左端）を軸にして、尾が右上に伸びる向きに傾ける
                        rotate: -meteor.angle,
                        transformOrigin: 'left center',
                        borderRadius: meteor.thickness,
                        background: 'linear-gradient(to right, rgba(255,255,255,1), rgba(255,236,139,0.85) 20%, rgba(255,215,0,0) 100%)',
                    }}
                >
                    {/* 光る頭 */}
                    <div
                        style={{
                            position: 'absolute',
                            left: -meteor.thickness,
                            top: '50%',
                            width: meteor.thickness * 3,
                            height: meteor.thickness * 3,
                            transform: 'translateY(-50%)',
                            borderRadius: '50%',
                            background: '#FFFFFF',
                            boxShadow: `0 0 ${meteor.thickness * 4}px ${meteor.thickness * 1.5}px rgba(255, 236, 139, 0.9)`,
                        }}
                    />
                </motion.div>
            ))}
        </div>
    );
};

export default ShootingStarEffect;
