import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';

import ShootingStarEffect, { MAX_METEORS, METEOR_COUNT, meteorAngle } from './ShootingStarEffect';

describe('meteorAngle', () => {
  it('縦型・16:9 の画面は 30°、横に細長い帯は浅くする', () => {
    expect(meteorAngle(1080, 1920)).toBe(30);
    expect(meteorAngle(1920, 1080)).toBe(30);
    // /obs-overlay（1450x160）は対角線の傾き（約 6.3°）の 1.5 倍
    expect(meteorAngle(1450, 160)).toBeCloseTo(9.4, 1);
  });
});

describe('ShootingStarEffect', () => {
  it('表示した時点の trigger では流さない（OBS の再読み込みで出さない）', () => {
    render(<ShootingStarEffect trigger={100} />);
    expect(screen.queryAllByTestId('shooting-star')).toHaveLength(0);
  });

  it('trigger が変わったら流れ星を流す', () => {
    const { rerender } = render(<ShootingStarEffect trigger={undefined} />);
    expect(screen.queryAllByTestId('shooting-star')).toHaveLength(0);

    rerender(<ShootingStarEffect trigger={200} />);
    expect(screen.getAllByTestId('shooting-star')).toHaveLength(METEOR_COUNT);
  });

  it('続けて出しても、同時に流すのは上限まで', () => {
    const { rerender } = render(<ShootingStarEffect trigger={undefined} />);
    rerender(<ShootingStarEffect trigger={200} />);
    rerender(<ShootingStarEffect trigger={300} />);
    rerender(<ShootingStarEffect trigger={400} />);
    expect(screen.getAllByTestId('shooting-star')).toHaveLength(MAX_METEORS);
  });

  it('同じ trigger では出し直さない', () => {
    const { rerender } = render(<ShootingStarEffect trigger={undefined} />);
    rerender(<ShootingStarEffect trigger={300} />);
    rerender(<ShootingStarEffect trigger={300} />);
    expect(screen.getAllByTestId('shooting-star')).toHaveLength(METEOR_COUNT);
  });
});
