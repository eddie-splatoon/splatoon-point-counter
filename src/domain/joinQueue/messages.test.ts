import { describe, expect, it } from 'vitest';

import { formatCancelReply, formatFullReply, formatJoinAnnouncement, formatJoinReply, formatRoomHazard } from './messages';
import { JOIN_QUEUE_MAX_ENTRIES } from './queue';

describe('replies', () => {
  it('does not repeat the rating and adds how to write when it could not be read', () => {
    expect(formatJoinReply('ViewerA', 2, false)).toBe('ViewerA さん、受付しました（2 番目）。評価は気にせず気軽にどうぞ。※ !参加 だけでも OK');
    expect(formatJoinReply('ViewerA', 1, true)).toBe('ViewerA さん、受付しました（1 番目）。書き方: !参加 でんせつ820 / !参加 たつじん+1（!参加 だけでも OK）');
    expect(formatCancelReply('ViewerA')).toBe('ViewerA さん、受付を取り消しました。');
    expect(formatFullReply('ViewerA')).toBe(`ViewerA さん、ごめんなさい。受付がいっぱいです（${JOIN_QUEUE_MAX_ENTRIES} 人まで）。`);
  });
});

describe('formatRoomHazard', () => {
  it('shows the estimate with the unknown and wild people, without names', () => {
    expect(formatRoomHazard({ value: 210, unknown: 0, wild: 0 })).toBe('この部屋の推定キケン度 約 210%（でんせつ 250 相当・自己申告からの目安）');
    expect(formatRoomHazard({ value: 260, unknown: 1, wild: 2 }))
      .toBe('この部屋の推定キケン度 約 260%（でんせつ 500 相当・自己申告からの目安）。不明 1 人を除く・野良 2 人分は含まない');
  });
});

describe('formatJoinAnnouncement', () => {
  it('builds the announcements, with the recommendation for private jobs when known', () => {
    expect(formatJoinAnnouncement('merge', 200)).toBe('ここからは通常のバイトに合流します。配信者の評価は気にしなくて大丈夫です。一緒に楽しみましょう');
    expect(formatJoinAnnouncement('private', 205)).toBe('プライベートバイトの枠です。評価は減らないので、誰でも気軽にどうぞ。今日のおすすめは 205%、でんせつ 225 相当です');
    expect(formatJoinAnnouncement('private', null)).not.toContain('おすすめ');
  });
});
