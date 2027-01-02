// Twitch のクリップの依頼と結果
import {CLIP_EXPIRED_ERROR, CLIP_REQUEST_TTL_MS, ClipRequest, ClipResult, ClipSource} from '@/domain/clip/clip';

import {ClipRepository} from './ports';

export function createClipService({clips}: {clips: ClipRepository}) {
    /** Twitch 連携スクリプトが TTL 内に処理しなかった依頼を失敗にする（後から別の瞬間のクリップを作らないように） */
    const expireStale = (now: number): void => clips.failPendingBefore(now - CLIP_REQUEST_TTL_MS, now, CLIP_EXPIRED_ERROR);

    /** 処理待ちの依頼（古い順） */
    function listPending(now = Date.now()): ClipRequest[] {
        expireStale(now);
        return clips.listPending();
    }

    /** 依頼の一覧（新しい順） */
    function list(limit = 50, now = Date.now()): ClipRequest[] {
        expireStale(now);
        return clips.list(limit);
    }

    /** クリップを依頼する。処理待ちの依頼があればそれを返す（連呼・連打で同じ場面のクリップを重ねて作らない） */
    const request = (source: ClipSource, now = Date.now()): ClipRequest => listPending(now)[0] ?? clips.add(source, now);

    /**
     * 処理待ちの依頼に結果を書き込む。無い・処理済みなら null。
     * 作成中に期限切れにされた依頼も、作れたクリップは履歴に残すため結果を書き込めるようにする
     */
    const complete = (id: number, result: ClipResult, now = Date.now()): ClipRequest | null =>
        clips.complete(id, result, now, CLIP_EXPIRED_ERROR);

    /**
     * 履歴から消す（Twitch 上のクリップは消さない）。作成待ちのものは消さない
     * （作成中に消すと、作れたクリップの結果を書き込めずに失われるため）
     */
    function remove(id: number, now = Date.now()): 'deleted' | 'pending' | 'notFound' {
        expireStale(now);
        const clip = clips.find(id);
        if (!clip) return 'notFound';
        if (clip.status === 'pending') return 'pending';
        clips.remove(id);
        return 'deleted';
    }

    return {listPending, list, request, complete, remove};
}
