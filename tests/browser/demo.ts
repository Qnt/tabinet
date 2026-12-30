// The demo collection in a browser, without the extension.
import { type BrowserContextOptions, chromium, type Page } from 'playwright';
import { createServer } from 'vite';
import type { Hub } from '../../src/hub/hub';

export async function openDemo(options: BrowserContextOptions, prepare?: (page: Page) => Promise<void>) {
  const server = await createServer({
    configFile: new URL('../../playground/hub/vite.config.ts', import.meta.url).pathname,
    logLevel: 'error',
    server: { host: '127.0.0.1', port: 0 },
  });
  await server.listen();
  const browser = await chromium.launch({
      executablePath: process.env.CHROMIUM,
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    }),
    close = async () => {
      await browser.close();
      await server.close();
    };
  try {
    const page = await browser.newPage(options),
      hub = <T>(fn: (hub: Hub) => T) => page.evaluate(`(${fn.toString()})(window.hub)`) as Promise<T>;
    await prepare?.(page);
    await page.route('https://**/*', route => route.abort());
    await page.goto(server.resolvedUrls?.local[0] ?? '');
    await page.waitForFunction(() => 'hub' in window);
    return { page, server, hub, close };
  } catch (e) {
    await close();
    throw e;
  }
}
