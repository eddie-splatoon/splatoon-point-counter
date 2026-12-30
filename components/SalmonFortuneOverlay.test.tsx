import { act, render, screen } from '@testing-library/react';
import axios from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FortuneData } from '@/application/fortune/dto';
import { FORTUNE_DISPLAY_MS, FORTUNE_SHAKE_MS, FortuneId } from '@/domain/fortune/fortune';

import SalmonFortuneOverlay from './SalmonFortuneOverlay';

import type { ReactNode } from 'react';

vi.mock('axios');
// jsdom ではアニメーションが進まないので、motion を単純な要素に置き換える
vi.mock('motion/react', () => {
  const plain = (Tag: 'div' | 'p') =>
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    function Plain({ initial, animate, transition, onAnimationComplete, children, ...props }: Record<string, unknown>) {
      return <Tag {...props}>{children as ReactNode}</Tag>;
    };
  return { motion: { div: plain('div'), p: plain('p') } };
});
const mockedAxios = vi.mocked(axios);

const NOW = 1_700_000_000_000;
let data: FortuneData;

const draw = (id: number, startAt: number, fortune: FortuneId = 'kichi', userName = 'エディ') =>
  ({ id, userName, fortune, message: `${fortune}の文章`, startAt });
const respond = (...draws: FortuneData['draws']) => {
  data = { draws, soundVolume: 0.5, serverTime: Date.now() };
};
const advance = (ms: number) => act(async () => {
  await vi.advanceTimersByTimeAsync(ms);
});
const open = async (layout: 'landscape' | 'portrait' = 'landscape') => {
  render(<SalmonFortuneOverlay layout={layout} />);
  await advance(0);
};

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  data = { draws: [], soundVolume: 0.5, serverTime: NOW };
  mockedAxios.get.mockReset();
  mockedAxios.get.mockImplementation(async (url: string) =>
    url === '/api/salmon-fortune' ? { data: { ...data, serverTime: Date.now() }, status: 200 } : { data: { fontFamily: 'FOT-Kurokane Std' }, status: 200 });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('SalmonFortuneOverlay', () => {
  it('shakes the box first, then shows the fortune and the message, and disappears', async () => {
    await open();
    expect(screen.queryByTestId('salmon-fortune')).not.toBeInTheDocument();

    respond(draw(1, NOW + 700));
    await advance(500);
    expect(screen.queryByTestId('salmon-fortune')).not.toBeInTheDocument();
    await advance(700);
    expect(screen.getByTestId('salmon-fortune')).toHaveTextContent('エディさんの今日の運勢は…');
    expect(screen.queryByTestId('salmon-fortune-label')).not.toBeInTheDocument();

    await advance(FORTUNE_SHAKE_MS);
    expect(screen.getByTestId('salmon-fortune-label')).toHaveTextContent('吉');
    expect(screen.getByTestId('salmon-fortune-message')).toHaveTextContent('kichiの文章');

    await advance(FORTUNE_DISPLAY_MS - FORTUNE_SHAKE_MS);
    expect(screen.queryByTestId('salmon-fortune')).not.toBeInTheDocument();
  });

  it('shows the waiting draws one after another', async () => {
    await open();
    respond(draw(1, NOW, 'daikichi', '一人目'), draw(2, NOW + FORTUNE_DISPLAY_MS, 'daikyo', '二人目'));
    // 問い合わせ（500ms）で受け取った後に始まる
    await advance(501);
    expect(screen.getByTestId('salmon-fortune-name')).toHaveTextContent('一人目');
    await advance(FORTUNE_DISPLAY_MS);
    expect(screen.getAllByTestId('salmon-fortune')).toHaveLength(1);
    expect(screen.getByTestId('salmon-fortune-name')).toHaveTextContent('二人目');
    await advance(FORTUNE_SHAKE_MS);
    expect(screen.getByTestId('salmon-fortune-label')).toHaveTextContent('大凶');
  });

  it('hides the current draw and skips the waiting one when they are taken back', async () => {
    await open();
    const [first, second, third] = [draw(1, NOW, 'kichi', '一人目'), draw(2, NOW + FORTUNE_DISPLAY_MS, 'kyo', '二人目'), draw(3, NOW + FORTUNE_DISPLAY_MS * 2, 'kyo', '三人目')];
    respond(first, second, third);
    await advance(501);
    expect(screen.getByTestId('salmon-fortune-name')).toHaveTextContent('一人目');

    respond(second, third);
    await advance(500);
    expect(screen.queryByTestId('salmon-fortune')).not.toBeInTheDocument();

    // 始まる直前（受け取った後）に取り消されても出ない
    await advance(FORTUNE_DISPLAY_MS - 1_600);
    respond(third);
    await advance(3_000);
    expect(screen.queryByTestId('salmon-fortune')).not.toBeInTheDocument();
    await advance(FORTUNE_DISPLAY_MS - 1_000);
    expect(screen.getByTestId('salmon-fortune-name')).toHaveTextContent('三人目');
  });

  it('does not show what had already started when the page opened', async () => {
    respond(draw(1, NOW - 1_000));
    await open();
    await advance(1_000);
    expect(screen.queryByTestId('salmon-fortune')).not.toBeInTheDocument();
  });

  it('uses the shared font, and a larger size for the portrait layout', async () => {
    await open('portrait');
    const area = screen.getByTestId('salmon-fortune-area');
    expect(area).toHaveAttribute('data-layout', 'portrait');
    expect(area).toHaveStyle({ width: '1000px', height: '320px', fontFamily: 'FOT-Kurokane Std' });
  });
});
