import { describe, expect, it } from 'vitest';

import { parseManualWeapon } from './weaponCard';

describe('parseManualWeapon', () => {
  it('accepts a known weapon', () => {
    expect(parseManualWeapon({ weapon: 'pablo', obtained: false })).toEqual({ weapon: 'pablo', obtained: false });
  });

  it.each([
    ['null body', null],
    ['an unknown weapon', { weapon: 'splatscope', obtained: true }],
    ['a missing obtained', { weapon: 'pablo' }],
    ['a non-boolean obtained', { weapon: 'pablo', obtained: 'true' }],
  ])('rejects %s', (_, body) => {
    expect(typeof parseManualWeapon(body)).toBe('string');
  });
});
