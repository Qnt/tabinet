// The prototype page needs sites to turn into cards. These are invented and drawn here, so nobody else's pages are in the repository.
// After a change in them or in src/page: bun run lab:photograph
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { build } from 'vite';

const at = (path: string) => new URL(path, import.meta.url),
  result = await build({
    configFile: false,
    logLevel: 'error',
    build: { write: false, lib: { entry: at('./read.ts').pathname, name: 'site', formats: ['iife'] } },
  }),
  output = Array.isArray(result) ? result[0] : result;
if (!('output' in output) || output.output[0].type !== 'chunk') throw new Error('No reader');
const code = output.output[0].code,
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM }),
  sites = [];
try {
  for (const file of readdirSync(at('.')).filter(f => f.endsWith('.html'))) {
    const id = file.replace('.html', ''),
      host = `${id}.example`,
      shoot = async (shape: 'w' | 'n', width: number, height: number) => {
        const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1.5 });
        await page.route('**/*', r =>
          r.request().isNavigationRequest()
            ? r.fulfill({ contentType: 'text/html', body: readFileSync(at(`./${file}`), 'utf8') })
            : r.abort(),
        );
        await page.goto(`https://${host}/`);
        await page.addScriptTag({ content: code });
        const found = await page.evaluate(() => (window as unknown as { site: typeof import('./read') }).site.read());
        await page.screenshot({
          path: at(`../public/${id}-${shape}.jpg`).pathname,
          type: 'jpeg',
          quality: 88,
        });
        await page.close();
        return found;
      },
      wide = await shoot('w', 1280, 800),
      narrow = await shoot('n', 390, 780);
    sites.push({ id, name: wide.portrait.name, host, w: wide.tiles, n: narrow.tiles, portrait: wide.portrait });
    console.log(id, wide.tiles.length, wide.portrait.blocks.length);
  }
  writeFileSync(at('../sites.json'), `${JSON.stringify(sites)}\n`);
} finally {
  await browser.close();
}
