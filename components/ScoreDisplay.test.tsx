import { render, screen, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import ScoreDisplay from './ScoreDisplay';

describe('ScoreDisplay', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const defaultProps = {
    scoreLabel: 'Current Score',
    scoreValue: '12345',
    fontSize: 60,
  };

  it('renders the label and initial value correctly', () => {
    render(<ScoreDisplay {...defaultProps} />);

    const label = screen.getByText('Current Score');
    const value = screen.getByText('12345');

    expect(label).toBeInTheDocument();
    expect(value).toBeInTheDocument();
  });

  it('applies the correct font sizes based on props', () => {
    render(<ScoreDisplay {...defaultProps} />);

    const label = screen.getByText('Current Score');
    const value = screen.getByText('12345');

    expect(label.style.fontSize).toBe(`${60 * 0.6}px`);
    expect(value.style.fontSize).toBe('60px');
  });

  it('shows animation and updates value when scoreValue prop changes', () => {
    const { rerender } = render(<ScoreDisplay {...defaultProps} />);
    
    // Initial state: no animation
    let value = screen.getByText('12345');
    expect(value.className).not.toContain('scale-125');

    // Rerender with new value
    rerender(<ScoreDisplay {...defaultProps} scoreValue="54321" />);

    // Now, the OLD value should be shown, but with animation classes
    value = screen.getByText('12345');
    expect(value.className).toContain('scale-125');
    expect(value.className).toContain('text-red-400');

    // Fast-forward time
    act(() => {
      vi.advanceTimersByTime(500);
    });
    
    // After the timeout, the NEW value is rendered, without animation
    const newValue = screen.getByText('54321');
    expect(newValue.className).not.toContain('scale-125');
    // The old value should be gone
    expect(screen.queryByText('12345')).not.toBeInTheDocument();
  });

  it('fitToWidth なら、幅に収まるまでラベルと値をまとめて縮める', () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(300);
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(600);
    render(<ScoreDisplay scoreLabel="現在のバイト評価" scoreValue="たつじん+3 450" fontSize={60} labelOneLine fitToWidth />);

    // 見えるほう（測るための見えない複製は aria-hidden の中）
    const value = screen.getAllByText('たつじん+3 450').find((el) => !el.closest('[aria-hidden]'))!;
    const label = screen.getAllByText('現在のバイト評価').find((el) => !el.closest('[aria-hidden]'))!;
    expect(parseFloat(value.style.fontSize)).toBeCloseTo(60 * 0.5 * 0.97);
    expect(parseFloat(label.style.fontSize)).toBeCloseTo(60 * 0.5 * 0.97 * 0.6);
    vi.restoreAllMocks();
  });

  it('fitToWidth でも、収まるときは元の大きさ', () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(600);
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(300);
    render(<ScoreDisplay scoreLabel="現在のバイト評価" scoreValue="720" fontSize={60} labelOneLine fitToWidth />);

    const value = screen.getAllByText('720').find((el) => !el.closest('[aria-hidden]'))!;
    expect(value.style.fontSize).toBe('60px');
    vi.restoreAllMocks();
  });
});
