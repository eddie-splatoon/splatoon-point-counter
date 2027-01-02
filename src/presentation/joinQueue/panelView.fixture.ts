import type { JoinQueuePanelView } from '@/application/joinQueue/dto';

/** 手元用の受付の状態（テスト用。受付中で、列に 3 人） */
export const panelView = (overrides: Partial<JoinQueuePanelView> = {}): JoinQueuePanelView => ({
  open: true,
  current: null,
  entries: [
    { position: 1, userId: '1', userName: 'ViewerA', rating: { tier: 8, points: 820, note: null }, unreadable: false, joinedAt: 1, ratedAt: 1 },
    { position: 2, userId: '2', userName: 'ViewerB', rating: { tier: 4, points: 3, note: 'たつじん+3 ではなく、たつじん 3 として読みました' }, unreadable: false, joinedAt: 2, ratedAt: 2 },
    { position: 3, userId: '3', userName: 'ViewerC', rating: null, unreadable: true, joinedAt: 3, ratedAt: 3 },
  ],
  streamer: { rating: { tier: 8, points: 820, note: null }, ratedAt: 0, source: 'record' },
  room: { estimate: 206, counted: 3, unknown: 1, wild: 0, stale: 1, lowest: 88, lowerTier: 1 },
  shiftStart: 2,
  recommended: { practice: 90, normal: 205, challenge: 333 },
  reconnectedAt: null,
  history: [],
  guideRemainingMs: null,
  password: '1111',
  revision: 1,
  ...overrides,
});
