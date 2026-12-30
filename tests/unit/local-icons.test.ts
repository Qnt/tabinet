import { expect, test } from 'bun:test';
import { localIcons } from '../../src/hub/browser';

test('missing icons use the local page then origin, ignore the default globe and share reads', async () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'chrome');
  const fetchBefore = globalThis.fetch;
  const requests: URL[] = [];
  try {
    Object.defineProperty(globalThis, 'chrome', {
      configurable: true,
      value: { runtime: { getURL: (path: string) => 'chrome-extension://example' + path } },
    });
    globalThis.fetch = Object.assign(
      async (input: RequestInfo | URL) => {
        const url = new URL(String(input));
        requests.push(url);
        return new Response(url.searchParams.get('pageUrl') === 'https://example.org/' ? 'image' : 'globe');
      },
      { preconnect: fetchBefore.preconnect },
    );
    const read = localIcons();
    const page = 'https://example.org/a';
    const expected = 'data:image/png;base64,' + btoa('image');
    expect(await Promise.all([read(page), read(page)])).toEqual([expected, expected]);
    expect(await read('https://missing.invalid/')).toBe('');
    expect(await read('file:///private')).toBe('');
    expect(requests.length).toBe(4);
    for (const url of requests) expect(url.href.startsWith('chrome-extension://example/_favicon/?')).toBe(true);
    expect(requests.slice(1).map(u => u.searchParams.get('pageUrl'))).toEqual([
      page,
      'https://example.org/',
      'https://missing.invalid/',
    ]);
  } finally {
    globalThis.fetch = fetchBefore;
    if (previous) Object.defineProperty(globalThis, 'chrome', previous);
    else Reflect.deleteProperty(globalThis, 'chrome');
  }
});
