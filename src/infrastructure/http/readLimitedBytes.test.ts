// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { readLimitedBytes } from './readLimitedBytes';

const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

describe('readLimitedBytes', () => {
  it('joins the chunks of the body', async () => {
    const body = new ReadableStream({
      start(controller) {
        for (const part of ['abc', 'de']) controller.enqueue(new TextEncoder().encode(part));
        controller.close();
      },
    });
    expect(text(await readLimitedBytes(new Response(body), 5, 'API'))).toBe('abcde');
    expect(await readLimitedBytes(new Response(null), 5, 'API')).toHaveLength(0);
  });

  it('stops reading when the body exceeds the limit, even without a Content-Length', async () => {
    let cancelled = false;
    const endless = new ReadableStream({
      pull: (controller) => controller.enqueue(new Uint8Array(4)),
      cancel: () => { cancelled = true; },
    });
    await expect(readLimitedBytes(new Response(endless), 5, 'API')).rejects.toThrow('API returned too large a response');
    expect(cancelled).toBe(true);
    await expect(readLimitedBytes(new Response('', { headers: { 'content-length': '6' } }), 5, 'API')).rejects.toThrow('too large');
  });
});
