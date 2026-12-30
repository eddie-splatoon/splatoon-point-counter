// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

import { globalState } from './globalState';

const KEY = '__globalStateTest';

afterEach(() => globalState(KEY, () => null).clear());

describe('globalState', () => {
  it('creates the initial value on the first read, only once', () => {
    const initial = vi.fn(() => ({ count: 0 }));
    const ref = globalState(KEY, initial);
    expect(initial).not.toHaveBeenCalled();

    ref.get().count += 1;

    expect(ref.get()).toEqual({ count: 1 });
    expect(initial).toHaveBeenCalledTimes(1);
  });

  it('shares the value between references with the same key (modules loaded per route)', () => {
    globalState(KEY, () => 'a').set('b');
    expect(globalState(KEY, () => 'c').get()).toBe('b');
  });

  it('starts from the initial value again after clear', () => {
    const ref = globalState(KEY, () => 'a');
    ref.set('b');
    ref.clear();
    expect(ref.get()).toBe('a');
  });
});
