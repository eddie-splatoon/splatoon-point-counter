// @vitest-environment node
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it } from 'vitest';

import { setAppState } from '@/infrastructure/sqlite/appState';
import { __TEST_ONLY_setDb, openDb } from '@/infrastructure/sqlite/connection';

import { getDefaultSidePanelSettings } from '../../../lib/sidePanelTypes';

import { GET, POST } from './route';

const post = (body: unknown, contentType = 'application/json') =>
  POST(new NextRequest('http://localhost/api/side-panel', {
    method: 'POST',
    headers: { 'Content-Type': contentType },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  }));

const settings = {
  fixedSlots: ['schedule'],
  rotationSlots: ['salmon', 'challenges', 'burndown'],
  rotateSeconds: 15,
  followerGoal: 20,
  tiktokFollowerGoal: 200,
  challenges: [{ id: 1, text: 'キケン度MAXでクリア', done: true }],
};

beforeEach(() => {
  __TEST_ONLY_setDb(openDb(':memory:'));
});

describe('Side panel API', () => {
  it('returns the default settings before anything is saved', async () => {
    expect(await (await GET()).json()).toEqual(getDefaultSidePanelSettings());
  });

  it('saves settings and returns them on GET', async () => {
    const response = await post(settings);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(settings);
    expect(await (await GET()).json()).toEqual(settings);
  });

  it('keeps settings saved before the follower goals and challenges existed', async () => {
    const saved: Record<string, unknown> = { ...settings };
    delete saved.followerGoal;
    delete saved.tiktokFollowerGoal;
    delete saved.challenges;
    setAppState('sidePanel', saved);
    expect(await (await GET()).json()).toEqual({ ...settings, followerGoal: null, tiktokFollowerGoal: null, challenges: [] });
  });

  it.each([
    ['auto rotation on', { visibleSlots: ['schedule'], autoRotate: true, enabledSlots: ['salmon', 'burndown'] }, { fixedSlots: [], rotationSlots: ['salmon', 'burndown'] }],
    ['auto rotation off', { visibleSlots: ['schedule', 'salmon'], autoRotate: false, enabledSlots: ['salmon'] }, { fixedSlots: ['schedule', 'salmon'], rotationSlots: [] }],
    ['a single activeSlot', { activeSlot: 'challenges', autoRotate: false, enabledSlots: ['salmon'] }, { fixedSlots: ['challenges'], rotationSlots: [] }],
  ])('reads settings saved in the older format with %s', async (_, slots, expected) => {
    const rest: Record<string, unknown> = { ...settings };
    delete rest.fixedSlots;
    delete rest.rotationSlots;
    setAppState('sidePanel', { ...rest, ...slots });
    expect(await (await GET()).json()).toEqual({ ...rest, ...expected });
  });

  it('falls back to the defaults when the saved settings are no longer valid', async () => {
    setAppState('sidePanel', { ...settings, fixedSlots: ['removed-slot'] });
    expect(await (await GET()).json()).toEqual(getDefaultSidePanelSettings());
  });

  it('returns 400 for invalid settings without saving them', async () => {
    const response = await post({ ...settings, rotateSeconds: 1 });
    expect(response.status).toBe(400);
    expect(await (await GET()).json()).toEqual(getDefaultSidePanelSettings());
  });

  it('returns 400 for invalid JSON', async () => {
    expect((await post('{invalid')).status).toBe(400);
  });

  it('returns 415 when Content-Type is not JSON', async () => {
    expect((await post(JSON.stringify(settings), 'text/plain')).status).toBe(415);
    expect(await (await GET()).json()).toEqual(getDefaultSidePanelSettings());
  });
});
