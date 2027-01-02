'use client';

import React, {useState, useEffect} from 'react';

import {useFitFontSize} from '@/presentation/shared/useFitFontSize';

interface ScoreDisplayProps {
    scoreLabel: string;
    scoreValue: string;
    fontSize: number;
    /** ラベルを決まった幅（150px）で折り返さず、1 行で出す（縦型配信用） */
    labelOneLine?: boolean;
    /** 親の幅に収まらなければ、ラベルと値をまとめて縮める（縦型配信用。「たつじん+3 450」などで右端が切れないように） */
    fitToWidth?: boolean;
}

const ScoreDisplay: React.FC<ScoreDisplayProps> = ({scoreLabel, scoreValue, fontSize, labelOneLine = false, fitToWidth = false}) => {
    const [displayValue, setDisplayValue] = useState(scoreValue);
    const [isAnimating, setIsAnimating] = useState(false);

    useEffect(() => {
        // If the incoming prop is different from what's displayed, trigger animation.
        if (scoreValue !== displayValue) {
            // eslint-disable-next-line react-hooks/set-state-in-effect
            setIsAnimating(true);
            // After the animation duration, update the display value to the new prop value
            // and turn off the animation.
            const timer = setTimeout(() => {
                setDisplayValue(scoreValue);
                setIsAnimating(false);
            }, 500); // Animation duration

            return () => clearTimeout(timer);
        }
    }, [scoreValue, displayValue]);

    const {containerRef, measureRef, fittedFontSize} = useFitFontSize(`${scoreLabel}\n${scoreValue}`, fontSize, fitToWidth);

    const baseClasses = "font-extrabold drop-shadow-[0_2px_2px_rgba(0,0,0,0.8)] transition-all duration-500 ease-out";
    const animationClasses = isAnimating ? 'scale-125 text-red-400' : 'scale-100 text-white';

    const box = (size: number, value: string, valueClasses: string) => (
        <span className="flex items-center space-x-4 bg-black/80 p-3 rounded-2xl shadow-2xl border-2 border-white/20 min-w-[400px]">
            <span
                className={`font-bold text-yellow-300 drop-shadow-[0_2px_2px_rgba(0,0,0,0.8)] text-center ${labelOneLine ? '' : 'w-[150px]'}`}
                style={{
                    fontSize: `${size * 0.6}px`,
                    whiteSpace: labelOneLine ? 'nowrap' : 'pre-wrap', // 改行を有効にする
                    lineHeight: 1.2,
                }}
            >
                {scoreLabel}
            </span>
            <span className={valueClasses} style={{fontSize: `${size}px`, whiteSpace: fitToWidth ? 'nowrap' : undefined}}>
                {value}
            </span>
        </span>
    );

    // During animation, we show the old value (which is still in displayValue). After animation, displayValue is updated to the new scoreValue
    const visible = box(fittedFontSize, displayValue, `${baseClasses} ${animationClasses}`);
    if (!fitToWidth) return visible;
    return (
        <div ref={containerRef} className="relative w-full">
            {/* 元の大きさで並べたときの幅を測る（見えない） */}
            <span ref={measureRef} aria-hidden className="invisible absolute left-0 top-0 w-max">{box(fontSize, scoreValue, 'font-extrabold')}</span>
            <span className="inline-block">{visible}</span>
        </div>
    );
};

export default ScoreDisplay;