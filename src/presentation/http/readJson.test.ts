// @vitest-environment node
import { NextResponse } from 'next/server';
import { describe, expect, it } from 'vitest';

import { readJson, rejectNonJson } from './readJson';

const request = (body: string, type?: string) =>
  new Request('http://localhost/api', { method: 'POST', body, headers: type === undefined ? {} : { 'Content-Type': type } });
const failure = async (result: unknown) => {
  if (!(result instanceof NextResponse)) throw new Error('not a response');
  return { status: result.status, body: await result.json() };
};

describe('readJson', () => {
  it('returns the parsed body, whatever its shape is', async () => {
    expect(await readJson(request('{"a":1}', 'application/json'))).toEqual({ body: { a: 1 } });
    expect(await readJson(request('null', 'Application/JSON; charset=utf-8'))).toEqual({ body: null });
  });

  it.each(['text/plain', 'application/x-www-form-urlencoded', undefined])('rejects a simple request (%s) that needs no preflight', async (type) => {
    expect(await failure(await readJson(request('{"a":1}', type)))).toEqual({ status: 415, body: { message: 'Content-Type must be application/json.' } });
  });

  it('rejects broken JSON', async () => {
    expect(await failure(await readJson(request('{bad', 'application/json')))).toEqual({ status: 400, body: { message: 'Invalid JSON.' } });
  });
});

describe('rejectNonJson', () => {
  it('only checks the Content-Type', () => {
    expect(rejectNonJson(request('{bad', 'application/json'))).toBeNull();
    expect(rejectNonJson(request('{}', 'text/plain'))?.status).toBe(415);
  });
});
