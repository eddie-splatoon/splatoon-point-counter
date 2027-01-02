// @vitest-environment node
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { getAppState, setAppState } from './appState';
import { __TEST_ONLY_setDb, openDb } from './connection';

describe('app_state', () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'overlay-db-'));
    __TEST_ONLY_setDb(openDb(':memory:'));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('returns null for a key that has not been saved', () => {
    expect(getAppState('missing')).toBeNull();
  });

  it('saves and overwrites a JSON value', () => {
    setAppState('key', { a: 1 });
    setAppState('key', { a: 2, list: ['x'] });
    expect(getAppState('key')).toEqual({ a: 2, list: ['x'] });
  });

  it('keeps values after reopening the database file', () => {
    const path = join(dir, 'data', 'overlay.db');
    const first = openDb(path);
    __TEST_ONLY_setDb(first);
    setAppState('key', { saved: true });
    first.close();

    __TEST_ONLY_setDb(openDb(path));
    expect(getAppState('key')).toEqual({ saved: true });
  });
});

describe('migration', () => {
  it('adds the weapons and played_at columns to a database created before they existed', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'overlay-db-'));
    try {
      const path = join(dir, 'overlay.db');
      const old = new DatabaseSync(path);
      old.exec(`
        CREATE TABLE salmon_sessions (id INTEGER PRIMARY KEY AUTOINCREMENT, started_at INTEGER NOT NULL, title TEXT NOT NULL DEFAULT '');
        CREATE TABLE salmon_jobs (
          id INTEGER PRIMARY KEY AUTOINCREMENT, session_id INTEGER NOT NULL, created_at INTEGER NOT NULL,
          golden_eggs INTEGER NOT NULL, boss_kills INTEGER NOT NULL, deaths INTEGER NOT NULL,
          cleared INTEGER NOT NULL, wave_reached INTEGER NOT NULL, stage TEXT NOT NULL DEFAULT '');
        INSERT INTO salmon_sessions (started_at) VALUES (1);
        INSERT INTO salmon_jobs (session_id, created_at, golden_eggs, boss_kills, deaths, cleared, wave_reached) VALUES (1, 1, 30, 10, 0, 1, 3);
      `);
      old.close();

      const db = openDb(path);
      expect(db.prepare('SELECT weapons, played_at FROM salmon_jobs').get()).toEqual({ weapons: '[]', played_at: null });
      // 詳細の列も足す（既存の記録は NULL）
      expect(db.prepare('SELECT hazard_level, job_rate_x100, king_name, king_defeated FROM salmon_jobs').get())
        .toEqual({ hazard_level: null, job_rate_x100: null, king_name: null, king_defeated: null });
      db.close();
      // 2回目以降に開いても列を足し直さない
      openDb(path).close();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('adds the job_kind column and moves the EX-WAVE from wave 4 to 6', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'overlay-db-'));
    try {
      const path = join(dir, 'overlay.db');
      const old = new DatabaseSync(path);
      old.exec(`
        CREATE TABLE salmon_sessions (id INTEGER PRIMARY KEY AUTOINCREMENT, started_at INTEGER NOT NULL, title TEXT NOT NULL DEFAULT '');
        CREATE TABLE salmon_jobs (
          id INTEGER PRIMARY KEY AUTOINCREMENT, session_id INTEGER NOT NULL, created_at INTEGER NOT NULL,
          golden_eggs INTEGER NOT NULL, boss_kills INTEGER NOT NULL, deaths INTEGER NOT NULL,
          cleared INTEGER NOT NULL, wave_reached INTEGER NOT NULL, stage TEXT NOT NULL DEFAULT '');
        CREATE TABLE salmon_job_waves (job_id INTEGER NOT NULL, wave INTEGER NOT NULL, delivered INTEGER, quota INTEGER,
          water_level TEXT, event TEXT, golden_appearances INTEGER, specials_used INTEGER, PRIMARY KEY (job_id, wave));
        INSERT INTO salmon_sessions (started_at) VALUES (1);
        INSERT INTO salmon_jobs (session_id, created_at, golden_eggs, boss_kills, deaths, cleared, wave_reached) VALUES (1, 1, 30, 10, 0, 1, 3);
        INSERT INTO salmon_job_waves (job_id, wave) VALUES (1, 3), (1, 4);
      `);
      old.close();

      const db = openDb(path);
      expect(db.prepare('SELECT job_kind FROM salmon_jobs').get()).toEqual({ job_kind: null });
      expect(db.prepare('SELECT wave FROM salmon_job_waves ORDER BY wave').all()).toEqual([{ wave: 3 }, { wave: 6 }]);
      // バイトチームコンテストの WAVE 4 を記録したあとに開き直しても動かさない
      db.prepare('INSERT INTO salmon_job_waves (job_id, wave) VALUES (1, 4)').run();
      db.close();
      const reopened = openDb(path);
      expect(reopened.prepare('SELECT wave FROM salmon_job_waves ORDER BY wave').all()).toEqual([{ wave: 3 }, { wave: 4 }, { wave: 6 }]);
      reopened.close();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('adds the recorded_count column to salmon_imports created before it existed', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'overlay-db-'));
    try {
      const path = join(dir, 'overlay.db');
      const old = new DatabaseSync(path);
      old.exec(`
        CREATE TABLE salmon_imports (
          id INTEGER PRIMARY KEY AUTOINCREMENT, status TEXT NOT NULL, requested_at INTEGER NOT NULL, started_at INTEGER,
          completed_at INTEGER, job_id INTEGER, played_at TEXT, captures TEXT NOT NULL DEFAULT '[]', error TEXT);
        INSERT INTO salmon_imports (status, requested_at) VALUES ('failed', 1);
      `);
      old.close();

      const db = openDb(path);
      expect(db.prepare('SELECT recorded_count FROM salmon_imports').get()).toEqual({ recorded_count: 0 });
      db.close();
      openDb(path).close();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
