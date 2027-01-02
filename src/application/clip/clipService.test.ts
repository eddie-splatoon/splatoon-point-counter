// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest';

import { clipService } from '@/composition/container';
import { resetForTest } from '@/composition/testing';
import { CLIP_EXPIRED_ERROR, CLIP_REQUEST_TTL_MS } from '@/domain/clip/clip';

const { request, list, listPending, complete, remove } = clipService;
const created = { status: 'created', clipId: 'FunnyClip-abc_123', editUrl: 'https://clips.twitch.tv/FunnyClip-abc_123/edit' } as const;

beforeEach(resetForTest);

describe('clip requests', () => {
  it('records a pending request', () => {
    const clip = request('voice', 1000);
    expect(clip).toMatchObject({ source: 'voice', status: 'pending', requestedAt: 1000, clipId: null, editUrl: null, error: null });
    expect(listPending(1000)).toEqual([clip]);
  });

  it('returns the pending request instead of creating another one', () => {
    const first = request('voice', 1000);
    expect(request('button', 2000)).toEqual(first);
    expect(list(50, 2000)).toHaveLength(1);
  });

  it('expires requests that were not processed in time', () => {
    const first = request('voice', 1000);
    const later = 1000 + CLIP_REQUEST_TTL_MS + 1;
    expect(listPending(later)).toEqual([]);
    expect(list(50, later)[0]).toMatchObject({ id: first.id, status: 'failed', error: CLIP_EXPIRED_ERROR, completedAt: later });

    // 期限切れの後は新しく依頼できる
    expect(request('voice', later).id).not.toBe(first.id);
  });

  it('writes the result only once', () => {
    const { id } = request('voice', 1000);
    expect(complete(id, created, 2000)).toMatchObject({ status: 'created', clipId: created.clipId, editUrl: created.editUrl, completedAt: 2000 });
    expect(complete(id, { status: 'failed', error: 'x' }, 3000)).toBeNull();
    expect(complete(999, created)).toBeNull();
  });

  it('keeps a clip that was created after the request expired', () => {
    const { id } = request('voice', 1000);
    list(50, 1000 + CLIP_REQUEST_TTL_MS + 1);
    expect(complete(id, created)).toMatchObject({ status: 'created', error: null });
  });

  it('lists clips newest first and deletes them from the history', () => {
    const first = request('voice', 1000);
    complete(first.id, { status: 'failed', error: 'offline' }, 1500);
    const second = request('button', 2000);
    expect(list(50, 2000).map((c) => c.id)).toEqual([second.id, first.id]);

    expect(remove(first.id, 2000)).toBe('deleted');
    expect(remove(first.id, 2000)).toBe('notFound');
    expect(list(50, 2000).map((c) => c.id)).toEqual([second.id]);
  });

  it('does not delete a pending request until it expires', () => {
    const { id } = request('voice', 1000);
    expect(remove(id, 2000)).toBe('pending');
    expect(remove(id, 1000 + CLIP_REQUEST_TTL_MS + 1)).toBe('deleted');
  });
});
