import { act, render, screen } from '@testing-library/react';
import axios from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import JoinGuideOverlayPage from './page';

vi.mock('axios');
const mockedAxios = vi.mocked(axios);

const respond = (guide: { password: string } | null) => {
  mockedAxios.get.mockImplementation(async (url: string) =>
    url === '/api/join-queue'
      ? { data: { open: true, current: null, entries: [], hazard: null, guide, revision: 1 }, status: 200 }
      : { data: { fontFamily: '' }, status: 200 });
};

describe('JoinGuideOverlayPage', () => {
  let poll: () => Promise<void>;

  beforeEach(() => {
    mockedAxios.get.mockReset();
    // オーバーレイのポーリング（1 秒）だけを手で呼ぶ。Testing Library の待ち合わせの setInterval はそのまま
    const realSetInterval = global.setInterval;
    vi.spyOn(global, 'setInterval').mockImplementation(((fn: () => Promise<void>, ms?: number) => {
      if (ms !== 1000) return realSetInterval(fn, ms);
      poll = fn;
      return 0;
    }) as unknown as typeof setInterval);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('出している間だけ、チャンネル名・パスワード・手順・注意を出す', async () => {
    respond({ password: '2580' });
    const { container } = render(<JoinGuideOverlayPage />);

    const guide = await screen.findByRole('region', { name: '合流のしかた' });
    expect(guide).toHaveTextContent('コメントに !参加');
    expect(guide).toHaveTextContent('チャンネル名にエディchを入れて「参加する！」');
    expect(guide).toHaveTextContent('通知リストのエディ©ついっちが「合流可能」になったら合流して');
    expect(guide).toHaveTextContent('＋ボタンでここ');
    expect(guide).toHaveTextContent('パスワード2580');
    expect(screen.getAllByRole('listitem').length).toBeGreaterThanOrEqual(3);
    expect(screen.getByRole('region', { name: '注意' })).toHaveTextContent('ゲーム内のなまえとプレイが配信に映ります');
    expect((container.firstChild as HTMLElement).style.width).toBe('1080px');

    respond(null);
    await act(async () => { await poll(); });
    expect(screen.queryByRole('region', { name: '合流のしかた' })).not.toBeInTheDocument();
  });

  it('画像が読み込めないときは枠だけ出す', async () => {
    respond({ password: '1111' });
    render(<JoinGuideOverlayPage />);

    const image = await screen.findByAltText('チャンネル名の入力');
    act(() => { image.dispatchEvent(new Event('error')); });
    expect(screen.queryByAltText('チャンネル名の入力')).not.toBeInTheDocument();
    expect(screen.getByText('画像を準備中')).toBeInTheDocument();
  });
});
