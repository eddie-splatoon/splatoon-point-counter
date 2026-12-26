import { render, screen } from '@testing-library/react';
import axios from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import JoinQueueOverlayVerticalPage from './page';

vi.mock('axios');
const mockedAxios = vi.mocked(axios);

describe('JoinQueueOverlayVerticalPage', () => {
  beforeEach(() => {
    mockedAxios.get.mockReset();
    vi.spyOn(global, 'setInterval').mockImplementation(vi.fn());
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('縦型では「コメントに」と書き、列は 8 人まで出す', async () => {
    const entries = Array.from({ length: 10 }, (_, i) => ({ position: i + 1, userName: `Viewer${i + 1}` }));
    mockedAxios.get.mockImplementation(async (url: string) =>
      url === '/api/join-queue'
        ? { data: { open: true, current: null, entries, hazard: null, revision: 1 }, status: 200 }
        : { data: { fontFamily: '' }, status: 200 });
    const { container } = render(<JoinQueueOverlayVerticalPage />);

    expect(await screen.findByRole('region', { name: '参加受付' })).toHaveTextContent('コメントに !参加 でんせつ820');
    expect(screen.getByText('Viewer8', { exact: false })).toBeInTheDocument();
    expect(screen.queryByText('Viewer9', { exact: false })).not.toBeInTheDocument();
    expect(screen.getByText('ほか 2 人')).toBeInTheDocument();
    expect((container.firstChild as HTMLElement).style.width).toBe('600px');
  });
});
