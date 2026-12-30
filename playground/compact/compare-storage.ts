import { deepStrictEqual } from 'node:assert';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { brotliCompressSync, brotliDecompressSync, constants } from 'node:zlib';
import { chromium } from 'playwright';
import type { Collection } from '../../src/store/cards';
import { decodeCollection, encodeCollection } from '../../src/store/portrait-binary';
import { storageChunks } from '../../src/store/snapshot';
import { breakdown, transform } from './transforms';

export async function compare(samples: Collection[]) {
  const results: {
    n: number;
    flags: number;
    raw: number;
    parts: ReturnType<typeof breakdown>;
    br: number;
    gz: number;
    brotli: number;
    gzip: number;
  }[] = [];
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
  try {
    const page = await browser.newPage();
    for (const sample of samples) {
      const n = sample.cards.length;
      const raw = new Uint8Array(await encodeCollection(sample).arrayBuffer());
      for (let flags = 0; flags < 8; flags++) {
        const packed = transform(raw, flags);
        if (!flags) deepStrictEqual(packed.result, raw);
        const br = brotliCompressSync(packed.result, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } });
        const restored = transform(Uint8Array.from(brotliDecompressSync(br)), 0, false).result;
        deepStrictEqual(restored, raw);
        deepStrictEqual(decodeCollection(restored.buffer), sample);
        const length = await page.evaluate(async text => {
          const bytes = Uint8Array.from(atob(text), c => c.charCodeAt(0));
          const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
          const gzip = await new Response(stream).blob();
          const decoded = new Uint8Array(
            await new Response(gzip.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
          );
          if (bytes.length !== decoded.length || bytes.some((v, i) => v !== decoded[i])) throw Error('gzip mismatch');
          return gzip.size;
        }, Buffer.from(packed.result).toString('base64'));
        const row = {
          n,
          flags,
          raw: packed.result.length,
          parts: breakdown(packed),
          br: br.length,
          gz: length,
          brotli: storageChunks(br).bytes,
          gzip: storageChunks(new Uint8Array(length)).bytes,
        };
        results.push(row);
        console.log(n, flags, row.raw, row.brotli, row.gzip);
      }
    }
  } finally {
    await browser.close();
  }
  const dir = new URL('./dist/', import.meta.url);
  mkdirSync(dir, { recursive: true });
  const template = readFileSync(new URL('./storage.html', import.meta.url), 'utf8');
  writeFileSync(
    new URL('storage.html', dir),
    template.replace('/*RESULTS*/', () => JSON.stringify(results)),
  );
  writeFileSync(new URL('storage.json', dir), JSON.stringify(results, null, 2));
}
