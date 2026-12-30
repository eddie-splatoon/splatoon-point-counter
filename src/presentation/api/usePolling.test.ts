import { act, renderHook } from '@testing-library/react';
import axios from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { usePolledApi } from './usePolledApi';
import { usePolling } from './usePolling';
import { useStreamFont } from './useStreamFont';

vi.mock('axios');
const mockedAxios = vi.mocked(axios);

/** 時間を進め、その間に始まった読み込みの反映まで待つ */
const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

/** パスごとの応答。無いパスは失敗させる */
const respond = (responses: Record<string, unknown>) =>
  mockedAxios.get.mockImplementation(async (path) => {
    if (!(path in responses)) throw new Error('offline');
    return { data: responses[path] };
  });

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('usePolling', () => {
  it('polls when shown and at every interval, until unmounted', async () => {
    const poll = vi.fn(async () => undefined);
    const { unmount } = renderHook(() => usePolling(poll, 1000));
    expect(poll).toHaveBeenCalledTimes(1);

    await advance(2500);
    expect(poll).toHaveBeenCalledTimes(3);

    unmount();
    await advance(5000);
    expect(poll).toHaveBeenCalledTimes(3);
  });

  it('polls only once without an interval', async () => {
    const poll = vi.fn(async () => undefined);
    renderHook(() => usePolling(poll));
    await advance(60_000);
    expect(poll).toHaveBeenCalledTimes(1);
  });

  it('calls the latest function without starting over', async () => {
    const first = vi.fn(async () => undefined);
    const second = vi.fn(async () => undefined);
    const { rerender } = renderHook(({ poll }) => usePolling(poll, 1000), { initialProps: { poll: first } });
    await advance(600);

    rerender({ poll: second });
    expect(second).not.toHaveBeenCalled();
    await advance(400);
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
  });
});

describe('usePolledApi', () => {
  it('shows nothing until every request has finished', async () => {
    let finishFont: (value: unknown) => void = () => undefined;
    mockedAxios.get.mockImplementation((path) =>
      path === '/api/break' ? Promise.resolve({ data: { active: true } }) : new Promise((resolve) => { finishFont = resolve; }));
    const { result } = renderHook(() => usePolledApi(['/api/break', '/api/stream-data'], 1000));

    await advance(0);
    expect(result.current).toEqual({ data: {}, polledAt: 0 });

    await act(async () => finishFont({ data: { fontFamily: 'Font' } }));
    expect(result.current.data).toEqual({ '/api/break': { active: true }, '/api/stream-data': { fontFamily: 'Font' } });
    expect(result.current.polledAt).toBe(Date.now());
  });

  it('keeps the previous value of an API that fails and updates the others', async () => {
    respond({ '/api/break': { active: true }, '/api/stream-data': { fontFamily: 'Font' } });
    const { result } = renderHook(() => usePolledApi(['/api/break', '/api/stream-data'], 1000));
    await advance(0);
    const firstPolledAt = result.current.polledAt;

    respond({ '/api/break': { active: false } });
    await advance(1000);
    expect(result.current.data).toEqual({ '/api/break': { active: false }, '/api/stream-data': { fontFamily: 'Font' } });
    expect(result.current.polledAt).toBe(firstPolledAt + 1000);
  });
});

describe('useStreamFont', () => {
  it('uses the shared font, and keeps it when the request fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    respond({ '/api/stream-data': { fontFamily: 'Font' } });
    const { result } = renderHook(() => useStreamFont());
    expect(result.current).toBe('sans-serif');
    await advance(0);
    expect(result.current).toBe('Font');

    respond({});
    await advance(2000);
    expect(warn).toHaveBeenCalled();
    expect(result.current).toBe('Font');
    warn.mockRestore();
  });
});
