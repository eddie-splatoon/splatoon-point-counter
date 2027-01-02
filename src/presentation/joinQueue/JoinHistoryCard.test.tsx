import { render, screen, within } from '@testing-library/react';
import axios from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import JoinHistoryCard from './JoinHistoryCard';
import { panelView } from './panelView.fixture';

vi.mock('axios');
const mockedAxios = vi.mocked(axios);

beforeEach(() => {
  vi.clearAllMocks();
  mockedAxios.get.mockResolvedValue({ data: panelView(), status: 200 });
});

describe('JoinHistoryCard', () => {
  it('shows the counts of past windows', async () => {
    mockedAxios.get.mockResolvedValue({
      data: panelView({ history: [{ openedAt: Date.parse('2026-11-16T09:00:00Z'), closedAt: Date.parse('2026-11-16T10:00:00Z'), joined: 4, called: 3, repeated: 1 }] }),
      status: 200,
    });
    render(<JoinHistoryCard />);

    const table = await screen.findByRole('table', { name: 'これまでの受付' });
    expect(within(table).getAllByRole('row')[1]).toHaveTextContent(/431$/);
  });
});
