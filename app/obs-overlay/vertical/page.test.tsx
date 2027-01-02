import { render, screen, waitFor } from '@testing-library/react';
import axios from 'axios';
import { describe, it, expect, vi, afterEach } from 'vitest';

import { getInitialStreamData } from '@/application/stream/testing';

import ObsOverlayVerticalPage from './page';

vi.mock('@/presentation/stream/ScoreDisplay', () => ({
  default: (props: { scoreLabel: string; scoreValue: string }) => (
    <div data-testid="ScoreDisplay">
      {props.scoreLabel} {props.scoreValue}
    </div>
  ),
}));
vi.mock('@/presentation/stream/MessageScroller', () => ({ default: () => <div data-testid="MessageScroller" /> }));
vi.mock('@/presentation/stream/RandomTipScroller', () => ({ default: () => <div data-testid="RandomTipScroller" /> }));
vi.mock('@/presentation/stream/effects/HeartEffect', () => ({ default: () => <div data-testid="HeartEffect" /> }));
vi.mock('@/presentation/stream/effects/StarEffect', () => ({ default: () => <div data-testid="StarEffect" /> }));
vi.mock('@/presentation/stream/effects/SparkleEffect', () => ({ default: () => <div data-testid="SparkleEffect" /> }));
vi.mock('@/presentation/stream/effects/BubbleEffect', () => ({ default: () => <div data-testid="BubbleEffect" /> }));
vi.mock('axios');

describe('ObsOverlayVerticalPage', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('スコア・メッセージ・Tips を 640x300 に出し、エフェクトは出さない（縦型は /effect-overlay が出す）', async () => {
    vi.mocked(axios.get).mockResolvedValue({
      status: 200,
      data: { ...getInitialStreamData(), scoreLabel: 'ハイスコア', scoreValue: '152', lastEvent: { name: 'LOVE', timestamp: 1 } },
    });
    const { container } = render(<ObsOverlayVerticalPage />);
    await waitFor(() => expect(screen.getByTestId('ScoreDisplay')).toHaveTextContent('ハイスコア 152'));
    expect(screen.getByTestId('MessageScroller')).toBeInTheDocument();
    expect(screen.getByTestId('RandomTipScroller')).toBeInTheDocument();
    expect(screen.queryByTestId('HeartEffect')).not.toBeInTheDocument();
    expect(container.firstChild).toHaveStyle({ width: '640px', height: '300px' });
  });
});
