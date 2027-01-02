'use client';

import React from 'react';

import {usePolledApi} from '@/presentation/api/usePolledApi';

import WeaponCard from './WeaponCard';

const POLLING_INTERVAL = 2000; // 2秒

/** オールランダムのブキ埋めカード。サーモンランタブで記録したブキ・ブキ埋めタブで埋めたブキを表示する */
const WeaponCardOverlay: React.FC = () => {
    const {data} = usePolledApi(['/api/weapon-card', '/api/stream-data'], POLLING_INTERVAL);
    const card = data['/api/weapon-card'];

    return (
        <div className="inline-block p-2" style={{backgroundColor: 'transparent', fontFamily: data['/api/stream-data']?.fontFamily || 'sans-serif'}}>
            {card && <WeaponCard card={card}/>}
        </div>
    );
};

export default WeaponCardOverlay;
