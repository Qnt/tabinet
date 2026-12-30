import { masses } from '../../src/engine/core';
import type { Colors, Kind, Portrait } from '../../src/engine/types';

const keys = ['paper', 'ink', 'a', 'b', 'c'] as const;
const kinds: Kind[] = ['m', 'h', 't', 'b', 'p'];
const fonts = ['sans', 'serif', 'mono'];
const slots = (size: number) => (size === 32 ? 5 : size === 48 ? 8 : 9);
const quantize = (v: number, max: number) => Math.round(Math.min(1, Math.max(0, v)) * max);

// A visual snapshot for a single design. Keep the five resolved colors, not the source swatches.
// The address, display names, material, seed and user edits travel separately.
export function pack(p: Portrait, colors: Colors, size: 32 | 48 | 64) {
  const bytes = new Uint8Array(size);
  const view = new DataView(bytes.buffer);
  keys.forEach((key, i) => {
    const rgb = Number.parseInt(colors[key].slice(1), 16);
    bytes.set([rgb >> 16, rgb >> 8, rgb], i * 3);
  });
  bytes[15] = Math.max(0, fonts.indexOf(p.font)) | (quantize(p.round, 7) << 2) | (quantize((p.full - 1) / 5, 7) << 5);
  const count = slots(size);
  // Three bytes per rectangle: kind, four 5-bit coordinates and a multiline flag.
  masses(p)
    .slice(0, count)
    .forEach((m, i) => {
      const bits =
        (kinds.indexOf(m.t) + 1) |
        (quantize(m.x, 31) << 3) |
        (quantize(m.y, 31) << 8) |
        (Math.max(1, quantize(m.w, 31)) << 13) |
        (Math.max(1, quantize(m.h, 31)) << 18) |
        (Number(m.n > 1) << 23);
      view.setUint16(16 + i * 3, bits, true);
      bytes[18 + i * 3] = bits >> 16;
    });
  const rows = bytes.subarray(16 + count * 3, 16 + count * 3 + 20);
  for (let i = 0; i < rows.length; i++) {
    const start = Math.floor((i * p.strips.length) / rows.length);
    const end = Math.max(start + 1, Math.floor(((i + 1) * p.strips.length) / rows.length));
    let text = 0,
      media = 0;
    for (const s of p.strips.slice(start, end)) {
      text += s[0];
      media += s[1];
    }
    rows[i] = quantize(text / (end - start), 15) | (quantize(media / (end - start), 15) << 4);
  }
  if (size === 64) bytes[63] = Math.max(1, quantize(p.vw / p.vh / 4, 255));
  return bytes;
}

export function unpack(
  bytes: Uint8Array,
  { host, path, url, name, title }: Pick<Portrait, 'host' | 'path' | 'url' | 'name' | 'title'>,
) {
  if (![32, 48, 64].includes(bytes.length)) throw Error('Unknown portrait size');
  const colors = {} as Colors;
  keys.forEach((key, i) => {
    colors[key] = '#' + Array.from(bytes.subarray(i * 3, i * 3 + 3), b => b.toString(16).padStart(2, '0')).join('');
  });
  const count = slots(bytes.length),
    flags = bytes[15];
  const blocks: Portrait['blocks'] = [];
  for (let i = 16; i < 16 + count * 3; i += 3) {
    const b = bytes[i] | (bytes[i + 1] << 8) | (bytes[i + 2] << 16);
    const kind = kinds[(b & 7) - 1];
    if (kind)
      blocks.push([
        kind,
        ((b >> 3) & 31) / 31,
        ((b >> 8) & 31) / 31,
        ((b >> 13) & 31) / 31,
        ((b >> 18) & 31) / 31,
        null,
        1 + (b >> 23),
      ]);
  }
  const rows = bytes.subarray(16 + count * 3, 16 + count * 3 + 20);
  const portrait: Portrait = {
    v: 1,
    host,
    path,
    url,
    name,
    title,
    vw: bytes.length === 64 ? Math.round((bytes[63] * 3600) / 255) : 1280,
    vh: 900,
    full: 1 + ((flags >> 5) * 5) / 7,
    font: fonts[flags & 3],
    round: ((flags >> 2) & 7) / 7,
    bg: colors.paper,
    colors: keys.map(k => [colors[k], 1]),
    blocks,
    strips: Array.from({ length: 20 }, (_, i) => {
      const b = rows[Math.floor(((i + 0.5) * rows.length) / 20)];
      return [(b & 15) / 15, (b >> 4) / 15, colors.paper];
    }),
  };
  return { portrait, colors };
}
