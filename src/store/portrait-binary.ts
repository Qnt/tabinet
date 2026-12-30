// Snapshot v3. Keep the variable page metadata in a UTF-8 header and store the four
// dense tables in column order. The renderer receives the original tuples, in order.
import { roll } from '../engine/cards';
import { hash } from '../engine/core';
import type { Card, Portrait, Style } from '../engine/types';
import type { Collection, SavedCard } from './cards';

const tables = ['blocks', 'strips', 'colors', 'pix'] as const;
const kinds = ['m', 'h', 't', 'b', 'p'];
// k = block kind, c = color, f = thousandths, n = line count.
const format = { blocks: 'kffffcn', strips: 'ffc', colors: 'cf', pix: 'cf' };

// A full design remains readable for v2 snapshots and for unusual records missing a default field.
type Recipe = [Style, number, Record<string, unknown>?];
const json = (value: unknown) => JSON.stringify(value, (_, v) => (Object.is(v, -0) ? { $negativeZero: true } : v));
function recipe(card: Card, portrait: Portrait): Recipe | Card {
  const { style, seed } = card;
  const base = roll(portrait, seed, { style });
  if (Object.keys(base).some(k => !Object.hasOwn(card, k))) return card;
  const edits = Object.entries(card).filter(([k, v]) =>
    k === 'colors' ? json(v) !== json(base.colors) : !Object.is(v, Reflect.get(base, k)),
  );
  return edits.length ? [style, seed, Object.fromEntries(edits)] : [style, seed];
}

function metadata({ portrait, icon: _icon, card, changed, site, title, ...rest }: SavedCard) {
  const { blocks, strips, colors, pix, ...header } = portrait;
  const page = rest.page;
  // Restore only exact duplicates. A URL may retain anchors or tracking parameters.
  const common = {
    site: site === portrait.host ? undefined : site,
    title: title === portrait.title ? undefined : title,
    changed: changed === rest.made ? undefined : changed,
  };
  const sameUrl = header.url === page;
  if (sameUrl) delete header.url;
  return { ...rest, ...common, card: recipe(card, portrait), portrait: header, sameUrl: sameUrl || undefined };
}

// Compare the restored designs independently of property insertion order.
function checksum(cards: SavedCard[]) {
  return hash(
    json(
      cards.map(({ card }) =>
        Object.keys(card)
          .sort()
          .map(k => [k, Reflect.get(card, k)]),
      ),
    ),
  );
}
interface Header {
  cards: ReturnType<typeof metadata>[];
  designs?: number;
  order?: number[];
  groups: Collection['groups'];
  counts: number[][];
  exceptions: (number | string)[];
}

export function encodeCollection({ cards: original, groups }: Collection) {
  const order = original.map((_, i) => i).sort((i, j) => original[i].site.localeCompare(original[j].site));
  const cards = order.map(i => original[i]);
  const header: Header = {
    cards: cards.map(metadata),
    designs: checksum(original),
    order,
    groups,
    counts: [],
    exceptions: [],
  };
  const parts: Uint8Array<ArrayBuffer>[] = [];
  for (const name of tables) {
    const counts = cards.map(c => c.portrait[name]?.length ?? -1);
    header.counts.push(counts);
    const length = counts.reduce((n, c) => n + Math.max(0, c), 0);
    const schema = format[name];
    const columns = Array.from(schema, type => new Uint8Array(length * (type === 'c' ? 3 : type === 'f' ? 2 : 1)));
    let index = 0;
    for (const { portrait } of cards) {
      for (const row of portrait[name] ?? []) {
        if (row.length !== schema.length) throw Error('Unexpected portrait tuple');
        row.forEach((value, j) => {
          const type = schema[j],
            bytes = columns[j];
          if (type === 'c') {
            // Reserve two codes for null and literal strings (including the two reserved RGB colors).
            const rgb = typeof value === 'string' && /^#[0-9a-f]{6}$/.test(value) ? parseInt(value.slice(1), 16) : -1;
            const code = value === null ? 1 : rgb < 0 || rgb === 1 || rgb === 2 ? 2 : rgb;
            if (code === 2) header.exceptions.push(value!);
            bytes[3 * index] = code >> 16;
            bytes[3 * index + 1] = code >> 8;
            bytes[3 * index + 2] = code;
          } else if (type === 'k') {
            const k = kinds.indexOf(String(value));
            if (k < 0) throw Error('Unknown block kind');
            bytes[index] = k;
          } else {
            // Only use fixed point if division recovers the exact JS number, including its sign.
            const scale = type === 'f' ? 1000 : 1,
              sentinel = scale === 1 ? 255 : 65535;
            const q = Math.round(Number(value) * scale);
            const code = !Object.is(q, -0) && q >= 0 && q < sentinel && Object.is(q / scale, value) ? q : sentinel;
            if (code === sentinel) header.exceptions.push(value!);
            bytes[index] = code;
            if (scale !== 1) bytes[length + index] = code >> 8;
          }
        });
        index++;
      }
    }
    parts.push(...columns);
  }
  const encoded = new TextEncoder().encode(json(header));
  const size = new Uint8Array(4);
  new DataView(size.buffer).setUint32(0, encoded.length, true);
  return new Blob([size, encoded, ...parts]);
}

export function decodeCollection(buffer: ArrayBuffer): Collection {
  const size = new DataView(buffer).getUint32(0, true);
  const text = new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(buffer, 4, size));
  const { cards, groups, counts, exceptions, designs, order }: Header = JSON.parse(text, (_, v) =>
    v?.$negativeZero === true ? -0 : v,
  );
  let offset = 4 + size,
    literal = 0;
  const take = () => {
    if (literal >= exceptions.length) throw Error('Missing portrait value');
    return exceptions[literal++];
  };
  tables.forEach((name, t) => {
    const sizes = counts[t];
    if (sizes.length !== cards.length || sizes.some(n => !Number.isSafeInteger(n) || n < (name === 'pix' ? -1 : 0)))
      throw Error('Invalid portrait counts');
    const length = sizes.reduce((n, c) => n + Math.max(0, c), 0);
    const columns = Array.from(format[name], type => {
      const bytes = new Uint8Array(buffer, offset, length * (type === 'c' ? 3 : type === 'f' ? 2 : 1));
      offset += bytes.length;
      return (i: number) => {
        if (type === 'c') {
          const code = (bytes[i * 3] << 16) | (bytes[i * 3 + 1] << 8) | bytes[i * 3 + 2];
          return code === 1 ? null : code === 2 ? take() : '#' + code.toString(16).padStart(6, '0');
        }
        if (type === 'k') {
          if (!kinds[bytes[i]]) throw Error('Invalid block kind');
          return kinds[bytes[i]];
        }
        if (type === 'n') return bytes[i] === 255 ? take() : bytes[i];
        const code = bytes[i] | (bytes[length + i] << 8);
        return code === 65535 ? take() : code / 1000;
      };
    });
    let index = 0;
    cards.forEach(({ portrait }, i) => {
      if (sizes[i] === -1) return;
      const rows = Array.from({ length: sizes[i] }, () => {
        const row = columns.map(read => read(index));
        index++;
        return row;
      });
      Object.assign(portrait, { [name]: rows });
    });
  });
  if (offset !== buffer.byteLength || literal !== exceptions.length) throw Error('Unexpected portrait data');
  const restored = cards.map(({ card, portrait: header, sameUrl, ...fields }) => {
    const portrait = header as Portrait;
    if (sameUrl) portrait.url = fields.page;
    const rest = {
      ...fields,
      changed: fields.changed ?? fields.made,
      site: fields.site ?? portrait.host,
      title: fields.title ?? portrait.title ?? '',
    };
    if (!Array.isArray(card)) return { ...rest, icon: '', portrait, card };
    if (designs === undefined) throw Error('Missing design checksum');
    const [style, seed, edits] = card;
    const result = { ...roll(portrait, seed, { style }), ...edits } as Card;
    return { ...rest, icon: '', portrait, card: result };
  });
  if (order) {
    if (
      order.length !== restored.length ||
      new Set(order).size !== order.length ||
      order.some(i => !Number.isInteger(i) || i < 0 || i >= order.length)
    )
      throw Error('Invalid card order');
    const sorted = restored.slice();
    order.forEach((at, i) => {
      restored[at] = sorted[i];
    });
  }
  if (designs !== undefined && checksum(restored) !== designs) throw Error('Incompatible design generator');
  return { cards: restored, groups };
}
