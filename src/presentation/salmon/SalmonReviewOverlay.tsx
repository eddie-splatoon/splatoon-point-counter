'use client';

import React from 'react';

import {usePolledApi} from '@/presentation/api/usePolledApi';

import SalmonReview, {SalmonReviewLayout} from './SalmonReview';

const POLLING_INTERVAL = 5000; // 5秒（配信の最後に出すだけなので、こまめに取らなくてよい）

/** 振り返りのオーバーレイの本体（配信画面用と縦型配信用の 2 つのページで共通） */
const SalmonReviewOverlay: React.FC<{layout: SalmonReviewLayout}> = ({layout}) => {
    const {data} = usePolledApi(['/api/salmon/review', '/api/stream-data'], POLLING_INTERVAL);
    const review = data['/api/salmon/review'];

    return (
        <div style={{backgroundColor: 'transparent', fontFamily: data['/api/stream-data']?.fontFamily || 'sans-serif'}}>
            {review && <SalmonReview review={review} layout={layout}/>}
        </div>
    );
};

export default SalmonReviewOverlay;
