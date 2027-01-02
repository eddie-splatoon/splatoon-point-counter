// 視聴者参加の受付の文面（返信・お知らせ・配信画面）
import {JoinQueuePublicHazard, ratingOfHazard} from './hazard';
import {JOIN_QUEUE_MAX_ENTRIES} from './queue';
import {formatJoinRating} from './rating';

export const JOIN_HOW_TO = '!参加 でんせつ820 / !参加 たつじん+1（!参加 だけでも OK）';

/** 受付の返信（評価はくり返さない。読めなかったときは書き方を付ける） */
export function formatJoinReply(userName: string, position: number, unreadable: boolean): string {
    const head = `${userName} さん、受付しました（${position} 番目）。`;
    return unreadable ? `${head}書き方: ${JOIN_HOW_TO}` : `${head}評価は気にせず気軽にどうぞ。※ !参加 だけでも OK`;
}

export const formatCancelReply = (userName: string) => `${userName} さん、受付を取り消しました。`;
export const formatFullReply = (userName: string) => `${userName} さん、ごめんなさい。受付がいっぱいです（${JOIN_QUEUE_MAX_ENTRIES} 人まで）。`;

/** 「230%（でんせつ 350 相当）」 */
export const formatHazardWithRating = (hazard: number): string => `${hazard}%（${formatJoinRating(ratingOfHazard(hazard))} 相当）`;

/** 配信画面の文面（値は 10% ごとに丸めたもの） */
export function formatRoomHazard(hazard: JoinQueuePublicHazard): string {
    const notes = [
        hazard.unknown > 0 ? `不明 ${hazard.unknown} 人を除く` : null,
        hazard.wild > 0 ? `野良 ${hazard.wild} 人分は含まない` : null,
    ].filter((note) => note !== null);
    const head = `この部屋の推定キケン度 約 ${hazard.value}%（${formatJoinRating(ratingOfHazard(hazard.value))} 相当・自己申告からの目安）`;
    return notes.length === 0 ? head : `${head}。${notes.join('・')}`;
}

// 配信者が流すお知らせ（チャットに書き込んで読み上げる）
export const JOIN_ANNOUNCEMENT_KINDS = ['merge', 'private'] as const;
export type JoinAnnouncementKind = typeof JOIN_ANNOUNCEMENT_KINDS[number];

export function formatJoinAnnouncement(kind: JoinAnnouncementKind, recommended: number | null): string {
    if (kind === 'merge') return 'ここからは通常のバイトに合流します。配信者の評価は気にしなくて大丈夫です。一緒に楽しみましょう';
    const head = 'プライベートバイトの枠です。評価は減らないので、誰でも気軽にどうぞ。';
    // 読み上げるので括弧は使わない
    return recommended === null ? head : `${head}今日のおすすめは ${recommended}%、${formatJoinRating(ratingOfHazard(recommended))} 相当です`;
}
