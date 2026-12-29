import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import axios from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import SalmonFortuneSettingsPanel from './SalmonFortuneSettingsPanel';

vi.mock('axios');
const mockedAxios = vi.mocked(axios);

beforeEach(() => {
  vi.clearAllMocks();
  mockedAxios.get.mockResolvedValue({ data: { enabled: true, soundVolume: 0.5 }, status: 200 });
  mockedAxios.put.mockResolvedValue({ data: {}, status: 200 });
  mockedAxios.post.mockResolvedValue({ data: { result: 'queued', fortune: 'daikyo' }, status: 200 });
});

describe('SalmonFortuneSettingsPanel', () => {
  it('saves the switch and the sound volume right away', async () => {
    render(<SalmonFortuneSettingsPanel />);
    fireEvent.click(await screen.findByLabelText('コメントで引けるようにする'));
    await waitFor(() => expect(mockedAxios.put).toHaveBeenLastCalledWith('/api/salmon-fortune', { settings: { enabled: false, soundVolume: 0.5 } }));

    fireEvent.change(screen.getByRole('slider', { name: '効果音の音量' }), { target: { value: 0.2 } });
    await waitFor(() => expect(mockedAxios.put).toHaveBeenLastCalledWith('/api/salmon-fortune', { settings: { enabled: false, soundVolume: 0.2 } }));
    expect(screen.getByText('効果音の音量: 20%')).toBeInTheDocument();
  });

  it('draws a random or a chosen fortune for a test', async () => {
    render(<SalmonFortuneSettingsPanel />);
    const button = await screen.findByRole('button', { name: '試しに引く' });
    fireEvent.click(button);
    await waitFor(() => expect(mockedAxios.post).toHaveBeenLastCalledWith('/api/salmon-fortune', { action: 'test' }));
    expect(await screen.findByText(/引きました/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('試しに引く運勢'), { target: { value: 'daikyo' } });
    mockedAxios.post.mockResolvedValue({ data: { result: 'busy', fortune: null }, status: 200 });
    fireEvent.click(button);
    await waitFor(() => expect(mockedAxios.post).toHaveBeenLastCalledWith('/api/salmon-fortune', { action: 'test', fortune: 'daikyo' }));
    expect(await screen.findByText(/順番待ちがいっぱい/)).toBeInTheDocument();
  });

  it('reloads the settings when saving fails', async () => {
    mockedAxios.put.mockRejectedValue(new Error('down'));
    render(<SalmonFortuneSettingsPanel />);
    const toggle = await screen.findByLabelText('コメントで引けるようにする');
    fireEvent.click(toggle);
    expect(await screen.findByText('シャケみくじの設定を保存できませんでした。')).toBeInTheDocument();
    await waitFor(() => expect(toggle).toBeChecked());
  });
});
