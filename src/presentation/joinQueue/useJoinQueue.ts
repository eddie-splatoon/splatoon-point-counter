import axios from 'axios';
import {useCallback, useState} from 'react';

import {JoinQueuePanelView} from '@/application/joinQueue/dto';
import {getApi} from '@/presentation/api/client';
import {usePolling} from '@/presentation/api/usePolling';

export interface JoinQueueState {
    queue: JoinQueuePanelView | null;
    error: string;
    /** 操作を送って、応答の状態に置き換える。失敗したら failure を出す */
    send: (body: Record<string, unknown>, failure: string) => Promise<boolean>;
}

/** 視聴者参加の受付の手元用の状態（評価つき。/api/join-queue?view=panel）。pollMs を渡すと定期的に読み込み直す */
export const useJoinQueue = (pollMs?: number): JoinQueueState => {
    const [queue, setQueue] = useState<JoinQueuePanelView | null>(null);
    const [error, setError] = useState('');

    usePolling(async () => {
        try {
            setQueue(await getApi('/api/join-queue?view=panel'));
            setError('');
        } catch {
            setError('受付の列を読み込めませんでした。サーバーを確認してください。');
        }
    }, pollMs);

    const send = useCallback(async (body: Record<string, unknown>, failure: string): Promise<boolean> => {
        try {
            setQueue((await axios.post<JoinQueuePanelView>('/api/join-queue', body)).data);
            setError('');
            return true;
        } catch {
            setError(failure);
            return false;
        }
    }, []);

    return {queue, error, send};
};
