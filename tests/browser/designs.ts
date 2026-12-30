// Compare canvas PNGs on the same Chromium/SwiftShader version before and after engine changes.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { build } from 'vite';
import { outlines } from '../../outlines.ts';
import { shaders } from '../../shaders.ts';
import type { Portrait } from '../../src/engine/types';

const result = await build({
  configFile: false,
  plugins: [outlines(), shaders()],
  logLevel: 'error',
  build: { write: false, lib: { entry: 'tests/browser/render.ts', name: 'render', formats: ['iife'] } },
});
const output = Array.isArray(result) ? result[0] : result;
if (!('output' in output) || output.output[0].type !== 'chunk') throw Error('No renderer');
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage();
  await page.addScriptTag({ content: output.output[0].code });
  const samples: Portrait[] = JSON.parse(readFileSync('playground/samples.json', 'utf8'));
  const hashes: Record<string, string> = {};
  for (const sample of [samples[0], { ...samples[1], name: 'Пример ABC' }]) {
    const images = await page.evaluate(
      p => (window as unknown as { render: typeof import('./render') }).render.designs(p),
      sample,
    );
    for (const [style, image] of Object.entries(images))
      hashes[sample.name + ' ' + style] = createHash('sha256').update(image).digest('hex');
  }
  const file = 'tests/browser/designs.json';
  if (process.argv.includes('--record')) writeFileSync(file, JSON.stringify(hashes, null, 2) + '\n');
  else assert.deepEqual(hashes, JSON.parse(readFileSync(file, 'utf8')));
  console.log(Object.keys(hashes).length, 'card images checked');
} finally {
  await browser.close();
}
