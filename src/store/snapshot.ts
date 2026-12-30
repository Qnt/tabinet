// Sync the active collection. Favicon data and rendered pictures stay on the local device.
// The storage API charges the UTF-8 size of JSON values plus their keys. All envelope text is ASCII.
import type { BrotliWasmType } from 'brotli-wasm';
import { decodeBase64 } from '../bytes';
import type { Collection } from './cards';
import { decodeCollection, encodeCollection } from './portrait-binary';
import { parsePrintable, printable } from './printable';

export const SYNC_BYTES = 102400;
const ITEM_BYTES = 8192,
  ITEMS = 512,
  previous = 'snapshot.2.',
  prefix = 'snapshot.3.',
  brotliPrefix = 'snapshot.4.';
type Brotli = Pick<BrotliWasmType, 'compress' | 'decompress'>;
const chunkSize = 6630; // 4080 pairs plus padding and space for the key and JSON quotes.

export async function snapshot(collection: Collection, reserved = { bytes: 0, items: 0 }, brotli?: Brotli) {
  const encoded = encodeCollection(collection);
  if (brotli) {
    const input = new Uint8Array(await encoded.arrayBuffer());
    const compressed = brotli.compress(input, { quality: 11 });
    return { binary: encoded.size, ...storageChunks(compressed, reserved, brotliPrefix) };
  }
  const stream = encoded.stream().pipeThrough(new CompressionStream('gzip'));
  const compressed = new Uint8Array(await new Response(stream).arrayBuffer());
  return { binary: encoded.size, ...storageChunks(compressed, reserved) };
}

// Measure the actual storage envelope even for codecs tested outside the browser.
export function storageChunks(compressed: Uint8Array, reserved = { bytes: 0, items: 0 }, version = prefix) {
  const items: Record<string, string> = {};
  let bytes = 0,
    count = 0;
  for (let i = 0; i < compressed.length; i += chunkSize) {
    const name = version + count++;
    const value = printable(compressed.subarray(i, i + chunkSize));
    const cost = name.length + value.length + 2;
    if (cost > ITEM_BYTES) throw Error('Snapshot item too large');
    items[name] = value;
    bytes += cost;
  }
  const fits = bytes + reserved.bytes <= SYNC_BYTES && count + reserved.items <= ITEMS;
  // Never return a partial collection, even when only the last chunk exceeds quota.
  return { bytes, count, compressed: compressed.length, items: fits ? items : null };
}

// Decode a complete set produced above. A single gzip stream checks integrity across chunk boundaries.
export async function readSnapshot(items: Record<string, string>, brotli?: Brotli): Promise<Collection> {
  const keys = Object.keys(items);
  const version = [brotliPrefix, prefix, previous].find(v => keys.some(k => k.startsWith(v)));
  if (!version) throw Error('Missing snapshot');
  const count = keys.filter(k => k.startsWith(version)).length;
  if (!count || count > ITEMS) throw Error('Invalid snapshot');
  const chunks = Array.from({ length: count }, (_, i) => {
    const value = items[version + i];
    if (!value || value.length + (version + i).length + 2 > ITEM_BYTES)
      throw Error('Missing or invalid snapshot chunk');
    return version === previous ? decodeBase64(value) : parsePrintable(value);
  });
  if (version === brotliPrefix) {
    if (!brotli) throw Error('Brotli unavailable');
    const bytes = new Uint8Array(await new Blob(chunks).arrayBuffer());
    return decodeCollection(Uint8Array.from(brotli.decompress(bytes)).buffer);
  }
  const stream = new Blob(chunks).stream().pipeThrough(new DecompressionStream('gzip'));
  return decodeCollection(await new Response(stream).arrayBuffer());
}
