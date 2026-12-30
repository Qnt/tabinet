import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { build } from 'vite';
import { outlines } from '../../outlines.ts';
import { shaders } from '../../shaders.ts';
import type { Style } from '../../src/engine/types';

const result = await build({
  configFile: false,
  plugins: [outlines(), shaders()],
  logLevel: 'error',
  build: { write: false, lib: { entry: 'playground/compact/render.ts', name: 'compact', formats: ['iife'] } },
});
const output = Array.isArray(result) ? result[0] : result;
if (!('output' in output) || output.output[0].type !== 'chunk') throw Error('No renderer');
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const cases: [number, Style?][] = [
  [2],
  [37],
  [64],
  [3],
  [53],
  [17],
  [13],
  [38],
  [28],
  [18],
  [46],
  [36],
  [11, 'graffiti'],
  [4, 'neon'],
  [88],
  [0],
  [22],
  [100],
];
const dir = new URL('./dist/', import.meta.url);
mkdirSync(dir, { recursive: true });
try {
  const page = await browser.newPage();
  await page.addScriptTag({ content: output.output[0].code });
  const rows: ReturnType<typeof import('./render').render>[] = [];
  for (const entry of cases) {
    const row = await page.evaluate(
      ([art, style]) => (window as unknown as { compact: typeof import('./render') }).compact.render(art, style),
      entry,
    );
    console.log(
      row.host,
      row.style,
      row.images.map(i => i.length),
    );
    rows.push(row);
  }
  const template = readFileSync(new URL('./compare.html', import.meta.url), 'utf8');
  writeFileSync(
    new URL('index.html', dir),
    template.replace('/*DATA*/', () => JSON.stringify(rows)),
  );
} finally {
  await browser.close();
}
