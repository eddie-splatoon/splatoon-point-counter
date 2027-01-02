import { describe, expect, it } from 'vitest';

import { parseId } from './parseId';

describe('parseId', () => {
  it.each([
    ['1', 1],
    ['42', 42],
    [null, null],
    ['', null],
    ['0', null],
    ['-1', null],
    ['1.5', null],
    ['01', null],
    ['abc', null],
  ])('parses %s as %s', (input, expected) => {
    expect(parseId(input)).toBe(expected);
  });
});
