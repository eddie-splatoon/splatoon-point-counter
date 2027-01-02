import { describe, expect, it } from 'vitest';

import { normalizeJoinPassword } from './guide';

describe('normalizeJoinPassword', () => {
  it('accepts 1-8 digits, converting full-width digits', () => {
    expect(normalizeJoinPassword('1111')).toBe('1111');
    expect(normalizeJoinPassword(' ０１２３ ')).toBe('0123');
  });

  it('rejects anything else', () => {
    expect(normalizeJoinPassword('')).toBeNull();
    expect(normalizeJoinPassword('12a4')).toBeNull();
    expect(normalizeJoinPassword('123456789')).toBeNull();
  });
});
