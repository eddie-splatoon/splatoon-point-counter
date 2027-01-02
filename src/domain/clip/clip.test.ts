import { describe, expect, it } from 'vitest';

import { parseClipResult } from './clip';

const created = { status: 'created', clipId: 'FunnyClip-abc_123', editUrl: 'https://clips.twitch.tv/FunnyClip-abc_123/edit' } as const;

describe('parseClipResult', () => {
  it('accepts a created or failed result', () => {
    expect(parseClipResult({ id: 1, ...created })).toEqual({ id: 1, result: created });
    expect(parseClipResult({ id: 1, status: 'failed', error: ' offline ' })).toEqual({ id: 1, result: { status: 'failed', error: 'offline' } });
  });

  it('truncates a long error', () => {
    const result = parseClipResult({ id: 1, status: 'failed', error: 'あ'.repeat(300) });
    expect(typeof result !== 'string' && result.result.status === 'failed' && result.result.error).toHaveLength(200);
  });

  it.each([
    [{ ...created }, 'id'],
    [{ id: 0, ...created }, 'id'],
    [{ id: 1, status: 'pending' }, 'status'],
    [{ id: 1, ...created, clipId: '../x' }, 'clipId'],
    [{ id: 1, ...created, editUrl: 'http://clips.twitch.tv/x/edit' }, 'editUrl'],
    [{ id: 1, ...created, editUrl: 'javascript:alert(1)' }, 'editUrl'],
    [{ id: 1, ...created, editUrl: 'https://evil.example/clips.twitch.tv' }, 'editUrl'],
    [{ id: 1, ...created, editUrl: 'https://clips.twitch.tv.evil.example/x' }, 'editUrl'],
    [{ id: 1, status: 'failed', error: ' ' }, 'error'],
  ])('rejects %j', (body, field) => {
    expect(parseClipResult(body)).toContain(field);
  });
});
