import {ClipRequest, ClipResult, ClipSource} from '@/domain/clip/clip';

/** クリップの依頼の保存先 */
export interface ClipRepository {
    /** 処理待ちの依頼を追加する */
    add(source: ClipSource, requestedAt: number): ClipRequest;
    find(id: number): ClipRequest | null;
    /** 処理待ちの依頼（古い順） */
    listPending(): ClipRequest[];
    /** 依頼の一覧（新しい順） */
    list(limit: number): ClipRequest[];
    /** before より前に依頼された処理待ちのものを、error で失敗にする */
    failPendingBefore(before: number, completedAt: number, error: string): void;
    /** 処理待ちの依頼と、expiredError で失敗にした依頼に、結果を書き込む。どちらでもなければ null */
    complete(id: number, result: ClipResult, completedAt: number, expiredError: string): ClipRequest | null;
    remove(id: number): void;
    /** from 以上 to 未満の時刻に依頼されて、作れたクリップの数 */
    countCreated(from: number, to: number): number;
}
