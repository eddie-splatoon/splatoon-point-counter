import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import axios from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MAX_TELOP_PRESETS, TelopPreset, getDefaultTelopSettings } from '@/domain/telop/telop';

import TelopPanel from './TelopPanel';

vi.mock('axios');
const mockedAxios = vi.mocked(axios);

const renderLoaded = async (presets: TelopPreset[] = getDefaultTelopSettings().presets) => {
  mockedAxios.get.mockResolvedValue({ data: { presets, current: null, revision: 0 }, status: 200 });
  render(<TelopPanel />);
  await screen.findByText('自由入力で出す');
};

const lastPosted = () => mockedAxios.post.mock.calls.at(-1)?.[1];
const lastPut = () => mockedAxios.put.mock.calls.at(-1)?.[1] as { presets: TelopPreset[] };
const editor = () => within(screen.getByTestId('telop-preset-editor'));

beforeEach(() => {
  vi.clearAllMocks();
  mockedAxios.post.mockResolvedValue({ data: {}, status: 200 });
  mockedAxios.put.mockResolvedValue({ data: {}, status: 200 });
});

describe('TelopPanel', () => {
  it('shows free text with Enter and clears the input', async () => {
    await renderLoaded();
    const input = screen.getByLabelText('自由入力');

    fireEvent.change(input, { target: { value: ' ありがとう ' } });
    await act(async () => fireEvent.keyDown(input, { key: 'Enter' }));

    expect(lastPosted()).toEqual({ text: 'ありがとう', followFont: true, speak: false });
    expect(input).toHaveValue('');
  });

  it('shows free text without the common font when unchecked', async () => {
    await renderLoaded();

    fireEvent.click(screen.getByLabelText('共通設定のフォントで表示'));
    fireEvent.change(screen.getByLabelText('自由入力'), { target: { value: 'ありがとう' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: '出す' })));

    expect(lastPosted()).toEqual({ text: 'ありがとう', followFont: false, speak: false });
  });

  it('reads free text aloud when checked', async () => {
    await renderLoaded();

    fireEvent.click(screen.getByLabelText('読み上げる'));
    fireEvent.change(screen.getByLabelText('自由入力'), { target: { value: 'ありがとう' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: '出す' })));

    expect(lastPosted()).toEqual({ text: 'ありがとう', followFont: true, speak: true });
  });

  it('keeps the free text when showing it fails', async () => {
    await renderLoaded();
    mockedAxios.post.mockRejectedValueOnce(new Error('network'));
    const input = screen.getByLabelText('自由入力');

    fireEvent.change(input, { target: { value: 'ありがとう' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: '出す' })));

    expect(screen.getByText('テロップを出せませんでした。')).toBeInTheDocument();
    expect(input).toHaveValue('ありがとう');
  });

  it('does not show free text on Enter during IME composition', async () => {
    await renderLoaded();
    const input = screen.getByLabelText('自由入力');

    fireEvent.change(input, { target: { value: 'ありがとう' } });
    await act(async () => fireEvent.keyDown(input, { key: 'Enter', isComposing: true }));

    expect(mockedAxios.post).not.toHaveBeenCalled();
  });

  it('adds a preset with the next id', async () => {
    await renderLoaded();

    fireEvent.change(screen.getByLabelText('新しいプリセット'), { target: { value: 'カンスト!' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: '追加' })));

    expect(lastPut()).toEqual({ presets: [...getDefaultTelopSettings().presets, { id: 5, text: 'カンスト!', speak: false, followFont: true, display: true, chat: false }] });
    expect(editor().getByLabelText('5 番目の文')).toHaveValue('カンスト!');
  });

  it('cannot add more than the maximum number of presets', async () => {
    await renderLoaded(Array.from({ length: MAX_TELOP_PRESETS }, (_, i) => ({ id: i + 1, text: `p${i + 1}`, speak: false, followFont: true, display: true, chat: false })));

    fireEvent.change(screen.getByLabelText('新しいプリセット'), { target: { value: 'もう1つ' } });

    expect(screen.getByRole('button', { name: '追加' })).toBeDisabled();
  });

  it('toggles the icons, reorders with the arrow keys and deletes presets', async () => {
    await renderLoaded();
    const [nice, catapad] = getDefaultTelopSettings().presets;

    expect(screen.getByRole('button', { name: '「カタパッド残った…」を読み上げる' })).toHaveAttribute('aria-pressed', String(catapad.speak));
    await act(async () => fireEvent.click(screen.getByLabelText('「カタパッド残った…」を読み上げる')));
    expect(lastPut().presets[1]).toEqual({ ...catapad, speak: true });
    expect(screen.getByRole('button', { name: '「カタパッド残った…」を読み上げる' })).toHaveAttribute('aria-pressed', 'true');

    await act(async () => fireEvent.click(screen.getByLabelText('「カタパッド残った…」を共通設定のフォントで表示')));
    expect(lastPut().presets[1]).toEqual({ ...catapad, speak: true, followFont: false });

    await act(async () => fireEvent.click(screen.getByLabelText('「カタパッド残った…」を Twitch のチャットにも書き込む')));
    expect(lastPut().presets[1]).toEqual({ ...catapad, speak: true, followFont: false, chat: true });

    await act(async () => fireEvent.click(screen.getByLabelText('「カタパッド残った…」を配信画面のテロップに出す')));
    expect(lastPut().presets[1]).toEqual({ ...catapad, speak: true, followFont: false, display: false, chat: true });
    // テロップを外したので、コメントは外せない
    expect(screen.getByLabelText('「カタパッド残った…」を Twitch のチャットにも書き込む')).toBeDisabled();

    await act(async () => fireEvent.keyDown(screen.getByRole('button', { name: /「カタパッド残った…」を並べ替える/ }), { key: 'ArrowUp' }));
    expect(lastPut().presets.slice(0, 2).map((p) => p.id)).toEqual([catapad.id, nice.id]);

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'プリセット「ナイス!」を削除' })));
    expect(lastPut().presets.map((p) => p.text)).toEqual(['カタパッド残った…', '満潮きた', 'ヘルプ感謝']);
  });

  it('sends preset saves one at a time in order', async () => {
    await renderLoaded();
    let finishFirst: () => void = () => {};
    mockedAxios.put.mockImplementationOnce(() => new Promise((resolve) => { finishFirst = () => resolve({ data: {}, status: 200 }); }));

    await act(async () => fireEvent.click(screen.getByLabelText('「ナイス!」を読み上げる')));
    await act(async () => fireEvent.click(screen.getByLabelText('「満潮きた」を読み上げる')));
    expect(mockedAxios.put).toHaveBeenCalledTimes(1);

    await act(async () => finishFirst());
    expect(mockedAxios.put).toHaveBeenCalledTimes(2);
    expect(lastPut().presets.map((p) => p.speak)).toEqual([false, false, true, true]);
  });

  it('reloads the presets when saving fails', async () => {
    await renderLoaded();
    mockedAxios.put.mockRejectedValueOnce(new Error('network'));

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'プリセット「ナイス!」を削除' })));

    expect(screen.getByText('プリセットの保存に失敗しました。')).toBeInTheDocument();
    expect(editor().getByLabelText('1 番目の文')).toHaveValue('ナイス!');
  });

  it('notifies after a preset is saved and after reloading on failure', async () => {
    mockedAxios.get.mockResolvedValue({ data: { presets: getDefaultTelopSettings().presets, current: null, revision: 0 }, status: 200 });
    const onPresetsChange = vi.fn();
    render(<TelopPanel onPresetsChange={onPresetsChange} />);
    await screen.findByText('自由入力で出す');

    await act(async () => fireEvent.click(screen.getByLabelText('「ナイス!」を読み上げる')));
    expect(onPresetsChange).toHaveBeenCalledTimes(1);

    mockedAxios.put.mockRejectedValueOnce(new Error('network'));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'プリセット「ナイス!」を削除' })));
    expect(onPresetsChange).toHaveBeenCalledTimes(2);
  });

  it('shows the number keys on the first ten presets', async () => {
    await renderLoaded(Array.from({ length: 12 }, (_, i) => ({ id: i + 1, text: `p${i + 1}`, speak: false, followFont: true, display: true, chat: false })));

    expect(editor().getAllByLabelText(/^数字キー|番目（数字キーなし）$/).map((badge) => badge.textContent))
      .toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '11', '12']);
  });

  it('edits the text of a preset in one line and saves it after a pause', async () => {
    await renderLoaded();
    const [nice] = getDefaultTelopSettings().presets;
    const input = editor().getByLabelText('1 番目の文');

    fireEvent.change(input, { target: { value: 'ナイス!!' } });
    expect(mockedAxios.put).not.toHaveBeenCalled();

    await waitFor(() => expect(lastPut()?.presets[0]).toEqual({ ...nice, text: 'ナイス!!' }));
    expect(mockedAxios.put).toHaveBeenCalledTimes(1);
    expect(input.tagName).toBe('INPUT');
  });

  it('saves the text right away when leaving the field, and keeps the toggles changed meanwhile', async () => {
    await renderLoaded();
    const [nice] = getDefaultTelopSettings().presets;
    const input = editor().getByLabelText('1 番目の文');

    fireEvent.change(input, { target: { value: 'ナイスー!' } });
    await act(async () => fireEvent.click(screen.getByLabelText('「ナイス!」を読み上げる')));
    await act(async () => fireEvent.blur(input));

    expect(lastPut().presets[0]).toEqual({ ...nice, speak: !nice.speak, text: 'ナイスー!' });
  });

  it('keeps a trailing space while typing after the text is saved', async () => {
    await renderLoaded();
    const input = editor().getByLabelText('1 番目の文');

    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'ナイス ' } });
    await waitFor(() => expect(lastPut()?.presets[0].text).toBe('ナイス'));

    expect(input).toHaveValue('ナイス ');
  });

  it('does not send a save when a row is deleted while its text is waiting to be saved', async () => {
    await renderLoaded();

    fireEvent.change(editor().getByLabelText('1 番目の文'), { target: { value: 'ナイスー' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'プリセット「ナイス!」を削除' })));
    await act(() => new Promise((resolve) => setTimeout(resolve, 700)));

    expect(mockedAxios.put).toHaveBeenCalledTimes(1);
    expect(lastPut().presets.map((p) => p.text)).toEqual(['カタパッド残った…', '満潮きた', 'ヘルプ感謝']);
  });

  it('does not save an empty text', async () => {
    await renderLoaded();
    const input = editor().getByLabelText('1 番目の文');

    fireEvent.change(input, { target: { value: '   ' } });
    await act(async () => fireEvent.blur(input));

    expect(mockedAxios.put).not.toHaveBeenCalled();
    expect(input).toHaveAttribute('aria-invalid', 'true');
  });

  it('moves a preset by dragging its handle onto another row', async () => {
    await renderLoaded();
    const rows = editor().getAllByRole('listitem');

    fireEvent.dragStart(screen.getByRole('button', { name: /「ナイス!」を並べ替える/ }), { dataTransfer: { effectAllowed: '' } });
    fireEvent.dragOver(rows[2]);
    await act(async () => fireEvent.drop(rows[2]));

    expect(lastPut().presets.map((p) => p.text)).toEqual(['カタパッド残った…', '満潮きた', 'ナイス!', 'ヘルプ感謝']);
  });

  it('does not let both the telop and the chat be turned off', async () => {
    await renderLoaded();

    // 既定はテロップだけ ON なので、テロップは外せない
    expect(screen.getByRole('button', { name: '「ナイス!」を配信画面のテロップに出す' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '「ナイス!」を Twitch のチャットにも書き込む' })).toBeEnabled();
  });

  it('does not show presets with number keys (the telop bar handles them)', async () => {
    await renderLoaded();

    await act(async () => fireEvent.keyDown(document.body, { key: '1' }));

    expect(mockedAxios.post).not.toHaveBeenCalled();
  });
});
