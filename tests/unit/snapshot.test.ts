import { expect, test } from 'bun:test';
import deck from '../../playground/hub/deck.json';
import sites from '../../playground/hub/portraits.json';
import { roll } from '../../src/engine/cards';
import type { Portrait, Style } from '../../src/engine/types';
import type { Collection } from '../../src/store/cards';
import { decodeCollection, encodeCollection } from '../../src/store/portrait-binary';
import { parsePrintable, printable } from '../../src/store/printable';
import { readSnapshot, SYNC_BYTES, snapshot } from '../../src/store/snapshot';

const data: Collection = {
  groups: [{ id: 'g', name: 'Книги', made: 123, pinned: true, pinnedAt: 124 }],
  cards: deck.map(d => {
    const portrait = sites[d.art] as unknown as Portrait;
    return {
      page: d.url,
      site: d.host,
      title: d.page,
      portrait,
      card: roll(portrait, d.seed, { style: d.style as Style }),
      pins: ['name'],
      groups: ['g'],
      icon: 'data:image/png;base64,AA==',
      v: 2,
      made: 123,
      changed: 321,
    };
  }),
};

test('full portraits, receipt inputs, and edits survive a JSON storage round trip', async () => {
  const collection = structuredClone(data);
  const c = collection.cards[0];
  Object.assign(c, { note: 'Закладка 🌍', noted: 5, called: 'New title', renamed: 6, pinned: true, pinnedAt: 7 });
  c.card.name = 'Edited';
  c.card.colors.a = '#abcdef';
  delete c.portrait.pix;
  collection.cards[1].portrait.pix = [];
  const { items, bytes, count } = await snapshot(collection);
  expect(count).toBeGreaterThan(1);
  expect(items).not.toBeNull();
  const sizes = Object.entries(items!).map(([k, v]) => Buffer.byteLength(k + JSON.stringify(v)));
  expect(Math.max(...sizes)).toBeLessThanOrEqual(8192);
  expect(sizes.reduce((a, b) => a + b, 0)).toBe(bytes);
  const expected = structuredClone(collection);
  for (const card of expected.cards) card.icon = '';
  expect(await readSnapshot(JSON.parse(JSON.stringify(items)))).toStrictEqual(expected);
  expect((await snapshot(expected)).items).toEqual(items);
  expect(collection.cards[0].icon).toBe('data:image/png;base64,AA==');
  delete items![Object.keys(items!)[1]];
  await expect(readSnapshot(items!)).rejects.toThrow();
});
test('reserved space counts toward both quotas and overflow never returns a truncated collection', async () => {
  const collection = { cards: [], groups: [] };
  const { bytes, count } = await snapshot(collection);
  const exact = { bytes: SYNC_BYTES - bytes, items: 512 - count };
  expect((await snapshot(collection, exact)).items).not.toBeNull();
  expect((await snapshot(collection, { ...exact, bytes: exact.bytes + 1 })).items).toBeNull();
  expect((await snapshot(collection, { ...exact, items: exact.items + 1 })).items).toBeNull();
  const large = structuredClone(data);
  const bytesOfIcon = new Uint8Array(60000);
  crypto.getRandomValues(bytesOfIcon);
  large.cards[0].icon = 'data:image/png;base64,' + btoa(String.fromCharCode(...bytesOfIcon));
  expect((await snapshot(large)).items).toEqual((await snapshot(data)).items);
  large.cards[0].note = large.cards[0].icon;
  crypto.getRandomValues(bytesOfIcon);
  large.cards[1].note = btoa(String.fromCharCode(...bytesOfIcon));
  expect((await snapshot(large)).items).toBeNull();
});

test('binary portraits preserve literal colors, signs, weights, line counts and missing palettes', async () => {
  const collection = structuredClone(data);
  collection.cards = collection.cards.slice(0, 3);
  const [a, b, c] = collection.cards;
  a.portrait.blocks = [
    ['h', -0, -1.7, 0.0000001, 1 / 3, '#000001', 256],
    ['p', 0, 1, 2, 0.655, '#ABCDEF', 255],
  ];
  a.portrait.strips = [
    [0.2222, 1, '#000002'],
    [0, 0, null],
  ];
  b.portrait.colors = [
    ['#ffffff', 65.535],
    ['#000000', Number.MIN_VALUE],
  ];
  b.portrait.pix = [];
  delete c.portrait.pix;
  for (const entry of collection.cards) entry.icon = '';
  const bytes = await encodeCollection(collection).arrayBuffer();
  expect(decodeCollection(bytes)).toStrictEqual(collection);
  expect(() => decodeCollection(bytes.slice(0, -1))).toThrow();
  expect(() => decodeCollection(new Uint8Array(bytes.byteLength + 1).buffer)).toThrow();
});

test('a thousand complete records round trip before the quota decision', async () => {
  const cards = Array.from({ length: 1000 }, (_, i) => ({
    ...data.cards[i % data.cards.length],
    page: 'https://example.org/' + i,
    icon: '',
  }));
  const collection = { ...data, cards };
  expect(decodeCollection(await encodeCollection(collection).arrayBuffer())).toStrictEqual(collection);
});

test('a changed generator cannot silently substitute a different design', async () => {
  const buffer = await encodeCollection(data).arrayBuffer();
  const bytes = new Uint8Array(buffer);
  // The header can contain multibyte names. Locate the checksum by its ASCII key.
  const marker = Buffer.from('"designs":');
  const start = Buffer.from(buffer).indexOf(marker) + marker.length;
  expect(start).toBeGreaterThan(marker.length);
  bytes[start] = bytes[start] === 49 ? 50 : 49;
  expect(() => decodeCollection(buffer)).toThrow('Incompatible design generator');
});

test('a v2 snapshot with a complete design still decodes', async () => {
  const { portrait, ...rest } = data.cards[0];
  const { blocks, strips, colors, pix, ...header } = portrait;
  const legacy = {
    cards: [{ ...rest, icon: '', portrait: header }],
    groups: data.groups,
    counts: [[0], [0], [0], [-1]],
    exceptions: [],
  };
  const json = new TextEncoder().encode(JSON.stringify(legacy));
  const prefix = new Uint8Array(4);
  new DataView(prefix.buffer).setUint32(0, json.length, true);
  const compressed = new Blob([prefix, json]).stream().pipeThrough(new CompressionStream('gzip'));
  const value = btoa(String.fromCharCode(...new Uint8Array(await new Response(compressed).arrayBuffer())));
  expect(await readSnapshot({ 'snapshot.2.0': value })).toStrictEqual({
    cards: [{ ...rest, icon: '', portrait: { ...header, blocks: [], strips: [], colors: [] } }],
    groups: data.groups,
  });
});

test('printable chunks preserve every tail length and need no JSON escaping', () => {
  const data = crypto.getRandomValues(new Uint8Array(6630));
  for (const length of [...Array.from({ length: 40 }, (_, i) => i), 6629, 6630]) {
    const bytes = data.slice(0, length);
    const value = printable(bytes);
    expect(JSON.stringify(value)).toBe('"' + value + '"');
    expect(value.includes('<')).toBe(false);
    expect(parsePrintable(value)).toEqual(bytes);
  }
  expect(() => parsePrintable('!!!')).toThrow();
  expect(() => parsePrintable('!~~')).toThrow();
});

test('all combinations of storage transforms restore the exact v3 payload', async () => {
  const { transform, breakdown } = await import('../../playground/compact/transforms');
  const collection = structuredClone(data);
  const a = collection.cards[0];
  a.portrait.blocks = [
    ['h', 0.1, 65.534, 0.7, 0.2, '#000002', 5],
    ['m', 0, -1, 0.001, 1 / 3, null, 1],
  ];
  Object.assign(a, { noted: 2, renamed: 1, pinnedAt: 1234567890123 });
  const raw = new Uint8Array(await encodeCollection(collection).arrayBuffer());
  for (let flags = 0; flags < 8; flags++) {
    const encoded = transform(raw, flags);
    expect(transform(encoded.result, 0, false).result).toEqual(raw);
    expect(Object.values(breakdown(encoded)).reduce((a, b) => a + b, 0)).toBe(encoded.result.length);
  }
});

test('Brotli snapshots preserve edits and coexist with older gzip chunks', async () => {
  const { brotliCompressSync, brotliDecompressSync, constants } = await import('node:zlib');
  const codec = {
    compress(input: Uint8Array, options?: { quality?: number }) {
      return brotliCompressSync(input, { params: { [constants.BROTLI_PARAM_QUALITY]: options?.quality ?? 11 } });
    },
    decompress(input: Uint8Array) {
      return brotliDecompressSync(input);
    },
  };
  const collection = structuredClone(data);
  for (const c of collection.cards) c.icon = '';
  collection.cards[0].note = 'Проверка 🌍';
  const { items } = await snapshot(collection, undefined, codec);
  expect(items).not.toBeNull();
  expect(Object.keys(items!).every(k => k.startsWith('snapshot.4.'))).toBe(true);
  const older = (await snapshot({ cards: [], groups: [] })).items!;
  expect(await readSnapshot({ ...older, ...items }, codec)).toStrictEqual(collection);
  expect(await readSnapshot(older, codec)).toStrictEqual({ cards: [], groups: [] });
  await expect(readSnapshot(items!)).rejects.toThrow('Brotli unavailable');
});
