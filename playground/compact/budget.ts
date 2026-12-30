import { deepStrictEqual } from 'node:assert';
import { readFileSync } from 'node:fs';
import { brotliCompressSync, brotliDecompressSync, constants } from 'node:zlib';
import { chromium } from 'playwright';
import { build } from 'vite';
import type { Collection } from '../../src/store/cards';
import { decodeCollection, encodeCollection } from '../../src/store/portrait-binary';
import { SYNC_BYTES, storageChunks } from '../../src/store/snapshot.ts';
import { cards, groups, originals } from './fixtures';

if (process.argv[2] === '--compare') {
  const { compare } = await import('./compare-storage');
  await compare([
    { cards: originals, groups: [] },
    ...[400, 500, 600, 700, 1000].map(n => ({ cards: cards.slice(0, n), groups })),
  ]);
  process.exit(0);
}

// Brotli is a local benchmark only. Chromium does not need a bundled encoder to run the gzip experiment.
if (process.argv[2] === '--brotli') {
  for (const n of [137, 350, 400, 450, 500, 550, 600, 1000]) {
    const collection = n === originals.length ? { cards: originals, groups: [] } : { cards: cards.slice(0, n), groups };
    const encoded = await encodeCollection(collection).arrayBuffer();
    const compressed = brotliCompressSync(new Uint8Array(encoded), {
      params: { [constants.BROTLI_PARAM_QUALITY]: 11 },
    });
    const decoded = Uint8Array.from(brotliDecompressSync(compressed));
    deepStrictEqual(decodeCollection(decoded.buffer), collection);
    const { bytes, items } = storageChunks(compressed);
    console.log(n, 'cards, Brotli 11:', bytes, 'sync bytes,', items ? 'fits' : 'over quota');
  }
  process.exit(0);
}

// Run compression in Chromium: gzip sizes can vary between runtimes.
const result = await build({
  configFile: false,
  logLevel: 'error',
  build: { write: false, lib: { entry: 'src/store/snapshot.ts', name: 'codec', formats: ['iife'] } },
});
const output = Array.isArray(result) ? result[0] : result;
if (!('output' in output) || output.output[0].type !== 'chunk') throw Error('No codec');
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
try {
  const page = await browser.newPage();
  await page.addScriptTag({ content: output.output[0].code });
  async function measure(label: string, collection: Collection) {
    const result = await page.evaluate(async data => {
      const { snapshot, readSnapshot } = (window as unknown as { codec: typeof import('../../src/store/snapshot') })
        .codec;
      const { items, ...metrics } = await snapshot(data);
      return { ...metrics, decoded: items ? await readSnapshot(items) : null };
    }, collection);
    if (result.decoded)
      deepStrictEqual(result.decoded, { ...collection, cards: collection.cards.map(c => ({ ...c, icon: '' })) });
    console.log(
      label,
      collection.cards.length,
      'cards:',
      result.binary,
      'binary bytes,',
      result.compressed,
      'gzip bytes,',
      result.bytes,
      'sync bytes,',
      result.count,
      'items,',
      result.decoded ? 'verified' : 'over quota',
    );
    return result.decoded !== null;
  }
  console.log('Quota:', SYNC_BYTES, 'bytes. All active cards and packs.');
  if (process.argv[2]) {
    const { cards, groups, kind, version } = JSON.parse(readFileSync(process.argv[2], 'utf8'));
    if (kind !== 'site-cards' || version !== 1) throw Error('Expected a collection backup');
    await measure('Backup', { cards, groups });
  } else {
    await measure('Captured', { cards: originals, groups: [] });
    const label = 'Simulated';
    let limit = 1000;
    for (const n of [1000, 750, 500, 300, 250, 200, 175, 150, 125, 100, 75, 50, 40, 30, 25, 20, 15, 10, 5, 1]) {
      if (await measure(label, { cards: cards.slice(0, n), groups })) {
        let fit = n;
        while (limit - fit > 1) {
          const mid = Math.floor((limit + fit) / 2);
          if (await measure(label, { cards: cards.slice(0, mid), groups })) fit = mid;
          else limit = mid;
        }
        console.log(label, 'verified prefix:', fit);
        break;
      }
      limit = n;
    }
  }
} finally {
  await browser.close();
}
