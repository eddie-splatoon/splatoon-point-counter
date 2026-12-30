import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import axios from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import JoinStreamerRatingCard from './JoinStreamerRatingCard';
import { panelView } from './panelView.fixture';

vi.mock('axios');
const mockedAxios = vi.mocked(axios);

beforeEach(() => {
  vi.clearAllMocks();
  mockedAxios.get.mockResolvedValue({ data: panelView(), status: 200 });
});

describe('JoinStreamerRatingCard', () => {
  it('shows the streamer rating on the prepare screen', async () => {
    render(<JoinStreamerRatingCard />);

    expect(await screen.findByText('取り込んだ記録')).toBeInTheDocument();
    // 配信者（ratedAt 0）はシフトの開始（2）より前
    expect(screen.getByText('シフトが替わる前の評価（古い）')).toBeInTheDocument();
    expect(mockedAxios.get).toHaveBeenCalledTimes(1);
  });

  it('sets the streamer rating and goes back to the record', async () => {
    mockedAxios.post.mockResolvedValue({
      data: panelView({ streamer: { rating: { tier: 7, points: 50, note: null }, ratedAt: 5, source: 'manual' } }), status: 200,
    });
    render(<JoinStreamerRatingCard />);

    // 入力欄は「手で入れる」で開く
    expect(await screen.findByText('でんせつ 820')).toBeInTheDocument();
    expect(screen.queryByLabelText('配信者の評価')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '手で入れる' }));
    fireEvent.change(screen.getByLabelText('配信者の評価'), { target: { value: 'たつじん+3 50' } });
    fireEvent.click(screen.getByRole('button', { name: '入れる' }));
    await waitFor(() => expect(mockedAxios.post).toHaveBeenCalledWith('/api/join-queue', { action: 'streamer', rating: 'たつじん+3 50' }));
    expect(await screen.findByText('手入力')).toBeInTheDocument();
    expect(screen.queryByLabelText('配信者の評価')).not.toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: '取り込んだ記録に戻す' }));
    await waitFor(() => expect(mockedAxios.post).toHaveBeenCalledWith('/api/join-queue', { action: 'streamer', rating: null }));
  });

  it('shows an error when the streamer rating cannot be read', async () => {
    mockedAxios.post.mockRejectedValue(new Error('400'));
    render(<JoinStreamerRatingCard />);

    fireEvent.click(await screen.findByRole('button', { name: '手で入れる' }));
    fireEvent.change(screen.getByLabelText('配信者の評価'), { target: { value: 'あいうえお' } });
    fireEvent.click(screen.getByRole('button', { name: '入れる' }));
    expect(await screen.findByText('配信者の評価を読めませんでした（例: でんせつ820）。')).toBeInTheDocument();
  });
});
