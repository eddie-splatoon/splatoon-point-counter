import { render, screen, waitFor, act } from '@testing-library/react';
import axios from 'axios';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { getInitialStreamData } from '@/application/stream/testing';

import EffectOverlay from './EffectOverlay';

// エフェクトは受け取った trigger を出すだけの要素に置き換える
vi.mock('@/presentation/stream/effects/HeartEffect', () => ({
  default: ({ trigger }: { trigger?: number }) => <div data-testid="HeartEffect">{trigger ?? ''}</div>,
}));
vi.mock('@/presentation/stream/effects/SparkleEffect', () => ({
  default: ({ trigger }: { trigger?: number }) => <div data-testid="SparkleEffect">{trigger ?? ''}</div>,
}));
vi.mock('@/presentation/stream/effects/ShootingStarEffect', () => ({
  default: ({ trigger }: { trigger?: number }) => <div data-testid="ShootingStarEffect">{trigger ?? ''}</div>,
}));
vi.mock('@/presentation/stream/effects/StarEffect', () => ({ default: () => <div data-testid="StarEffect" /> }));
vi.mock('@/presentation/stream/effects/BubbleEffect', () => ({ default: () => <div data-testid="BubbleEffect" /> }));
vi.mock('@/presentation/stream/effects/FireworksEffect', () => ({ default: () => <div data-testid="FireworksEffect" /> }));
vi.mock('axios');

const respond = (lastEvent: { name: string; timestamp: number } | null) =>
  vi.mocked(axios.get).mockResolvedValue({ status: 200, data: { ...getInitialStreamData(), lastEvent } });

describe('EffectOverlay', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it('開いた時点で出ていたエフェクトは出さず、新しいものだけ出す', async () => {
    respond({ name: 'LOVE', timestamp: 100 });
    render(<EffectOverlay />);
    await waitFor(() => expect(axios.get).toHaveBeenCalledTimes(1));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(screen.getByTestId('HeartEffect')).toHaveTextContent('');

    respond({ name: 'SPARKLE', timestamp: 200 });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(screen.getByTestId('SparkleEffect')).toHaveTextContent('200');
    expect(screen.getByTestId('HeartEffect')).toHaveTextContent('');
  });

  it('SHOOTING_STAR で流れ星を出す', async () => {
    respond(null);
    render(<EffectOverlay />);
    await waitFor(() => expect(axios.get).toHaveBeenCalledTimes(1));
    respond({ name: 'SHOOTING_STAR', timestamp: 400 });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(screen.getByTestId('ShootingStarEffect')).toHaveTextContent('400');
    expect(screen.getByTestId('SparkleEffect')).toHaveTextContent('');
  });

  it('花火は FIREWORKS のときだけ出す', async () => {
    respond(null);
    render(<EffectOverlay />);
    await waitFor(() => expect(axios.get).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId('FireworksEffect')).not.toBeInTheDocument();
    respond({ name: 'FIREWORKS', timestamp: 300 });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(screen.getByTestId('FireworksEffect')).toBeInTheDocument();
  });
});
