import { render, screen, within } from '@testing-library/react';
import axios from 'axios';
import { describe, expect, it, vi } from 'vitest';

import ScreenStampHistoryCard from './ScreenStampHistoryCard';

vi.mock('axios');
const mockedAxios = vi.mocked(axios);

describe('ScreenStampHistoryCard', () => {
  it('shows the counts per stream, most shown first', async () => {
    mockedAxios.get.mockResolvedValue({
      data: {
        windows: [{
          startedAt: new Date(2026, 10, 18, 18, 0).getTime(),
          endedAt: null,
          lastShownAt: new Date(2026, 10, 18, 19, 0).getTime(),
          stamps: [{ id: 'donmai', label: 'ドンマイ', shown: 2, users: 2 }, { id: 'nice', label: 'ナイス', shown: 5, users: 3 }],
        }],
      },
      status: 200,
    });
    render(<ScreenStampHistoryCard />);
    const table = await screen.findByRole('table', { name: '画面スタンプの集計' });
    const rows = within(table).getAllByRole('row').slice(1).map((row) => row.textContent);
    expect(rows[0]).toContain('配信中');
    expect(rows[0]).toContain('ナイス53');
    expect(rows[1]).toBe('ドンマイ22');
  });
});
