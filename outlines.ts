// Only quadratic outlines, advance widths and bounds are needed in the browser.
import { readFileSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import { parse } from 'opentype.js';
import type { Plugin } from 'vite';

function packFont(file: string) {
  const font = parse(Uint8Array.from(readFileSync(file)).buffer);
  const map = font.tables.cmap.glyphIndexMap as Record<string, number>;
  const words: number[] = [];
  const u16 = (n: number) => {
    if (n < 0 || n > 65535 || !Number.isInteger(n)) throw Error('Invalid font metric');
    words.push(n & 255, n >> 8);
  };
  // Little-endian words. Each point stores on-curve/end bits and two 2-bit
  // delta modes (zero, positive byte, negative byte, biased 16-bit).
  u16(font.unitsPerEm);
  for (const [code, index] of [['65535', 0] as const, ...Object.entries(map)]) {
    const g = font.glyphs.get(index),
      box = g.getPath(0, 0, 1).getBoundingBox();
    u16(Number(code));
    const start = words.length;
    u16(0); // Byte span lets the reader skip unused glyphs.
    u16(g.advanceWidth ?? 0);
    // Half units cover most bounds. Keep exact doubles for curve extrema and signed zero.
    for (const n of [box.x1, box.x2, box.y1, box.y2]) {
      const value = Math.round(n * font.unitsPerEm * 2) + 32768;
      if (value > 0 && value <= 65535 && Object.is(n, (value - 32768) * (0.5 / font.unitsPerEm))) {
        u16(value);
      } else {
        u16(0);
        const metric = Buffer.alloc(8);
        metric.writeDoubleLE(n);
        words.push(...metric);
      }
    }
    const points =
      (g as typeof g & { points?: { x: number; y: number; onCurve: boolean; lastPointOfContour: boolean }[] }).points ??
      [];
    if (!points.length && g.path.commands.length) throw Error('Expected TrueType points');
    const flags: number[] = [];
    let x = 0,
      y = 0;
    for (const point of points) {
      const dx = point.x - x,
        dy = point.y - y;
      const kind = (d: number) => (!d ? 0 : d > 0 && d < 256 ? 1 : d < 0 && d > -256 ? 2 : 3);
      flags.push(+point.onCurve + 2 * Number(point.lastPointOfContour) + 4 * kind(dx) + 16 * kind(dy));
      for (const d of [dx, dy])
        if (kind(d) === 3) u16(d + 32768);
        else if (d) words.push(Math.abs(d));
      x = point.x;
      y = point.y;
    }
    // Store flags together, read from the end while coordinates advance from the front.
    words.push(...flags.reverse());
    const span = words.length - start;
    if (span > 65535) throw Error('Glyph too large');
    words[start] = span & 255;
    words[start + 1] = span >> 8;
  }
  return [words.length, deflateRawSync(Uint8Array.from(words), { level: 9 }).toString('base64')] as const;
}
export function outlines(): Plugin {
  return {
    name: 'card-outlines',
    enforce: 'pre',
    load(id) {
      if (!id.endsWith('.woff?outline')) return;
      const file = id.split('?')[0];
      this.addWatchFile(file);
      return 'export default ' + JSON.stringify(packFont(file));
    },
  };
}
