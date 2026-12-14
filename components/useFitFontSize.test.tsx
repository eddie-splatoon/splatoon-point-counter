import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';

import { useFitFontSize } from './useFitFontSize';

function Probe({ enabled }: { enabled: boolean }) {
  const { containerRef, measureRef, fittedFontSize } = useFitFontSize('とても長いメッセージ', 40, enabled);
  return (
    <div ref={containerRef}>
      <span ref={measureRef}>とても長いメッセージ</span>
      <p data-testid="size">{fittedFontSize}</p>
    </div>
  );
}

const stubWidths = (container: number, text: number) => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(container);
  vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(text);
};

describe('useFitFontSize', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('文字が枠より広ければ、収まるまで縮める', () => {
    stubWidths(300, 600);
    render(<Probe enabled />);
    expect(Number(screen.getByTestId('size').textContent)).toBeCloseTo(40 * 0.5 * 0.97);
  });

  it('収まるときは元の大きさ', () => {
    stubWidths(600, 300);
    render(<Probe enabled />);
    expect(screen.getByTestId('size')).toHaveTextContent('40');
  });

  it('enabled が false なら縮めない', () => {
    stubWidths(300, 600);
    render(<Probe enabled={false} />);
    expect(screen.getByTestId('size')).toHaveTextContent('40');
  });
});
