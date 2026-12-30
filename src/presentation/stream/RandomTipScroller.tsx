'use client';

import axios from 'axios';
import {motion, AnimatePresence} from 'motion/react';
import React, {useEffect, useState} from 'react';

import {useFitFontSize} from '@/presentation/shared/useFitFontSize';

interface RandomTipScrollerProps {
    fontSize: number;
    intervalSeconds: number;
    /** 長い Tips を折り返さず、枠の幅に収まるまで文字を縮める（縦型配信用） */
    fitToWidth?: boolean;
}

const RandomTipScroller: React.FC<RandomTipScrollerProps> = ({fontSize, intervalSeconds, fitToWidth = false}) => {
    const [tips, setTips] = useState<string[]>([]);
    const [currentIndex, setCurrentIndex] = useState(0);

    // 1. TSVデータをフェッチしてパースする
    useEffect(() => {
        const fetchTips = async () => {
            try {
                const response = await axios.get('/tips.tsv');
                const tsvText: string = response.data;
                // ヘッダー行を除き、空行、タイトル行、補足説明行をフィルタリング
                const parsedTips = tsvText
                    .split('\n')
                    .slice(1) // ヘッダー行 'text' をスキップ
                    .map(line => line.trim())
                    .filter(line => line.length > 0) // 空行をフィルタリング
                    .filter(line => !line.startsWith('###')) // タイトル行をスキップ
                    .filter(line => !line.startsWith('**')); // 補足説明行をスキップ
                setTips(parsedTips);
            } catch (error) {
                console.warn('Failed to fetch tips.tsv:', error);
            }
        };

        fetchTips().catch(console.warn);
    }, []);

    // 2. 一定間隔でランダムなインデックスを選ぶ
    useEffect(() => {
        if (tips.length === 0) return;

        const intervalId = setInterval(() => {
            const randomIndex = Math.floor(Math.random() * tips.length);
            setCurrentIndex(randomIndex);
        }, intervalSeconds * 1000);

        return () => clearInterval(intervalId);
    }, [tips, intervalSeconds]);

    const currentTip = tips[currentIndex] ?? '';
    const {containerRef, measureRef, fittedFontSize} = useFitFontSize(currentTip, fontSize, fitToWidth);

    return (
        <div ref={containerRef} className="relative overflow-hidden w-full flex items-center justify-center"
             style={{height: `${fontSize * 1.5}px`}}>
            {fitToWidth && (
                <span ref={measureRef} aria-hidden className="absolute invisible whitespace-nowrap font-medium" style={{fontSize: `${fontSize}px`}}>
                    {currentTip}
                </span>
            )}
            <AnimatePresence mode="wait">
                <motion.p
                    key={currentIndex}
                    initial={{opacity: 0, y: 10}}
                    animate={{opacity: 1, y: 0}}
                    exit={{opacity: 0, y: -10}}
                    transition={{duration: 0.5, ease: 'easeInOut'}}
                    className="absolute font-medium text-white/80 drop-shadow-lg"
                    style={{
                        fontSize: `${fittedFontSize}px`,
                        whiteSpace: fitToWidth ? 'nowrap' : undefined,
                    }}
                >
                    {currentTip}
                </motion.p>
            </AnimatePresence>
        </div>
    );
};

export default RandomTipScroller;
