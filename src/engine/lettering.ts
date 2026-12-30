// Lettering of all cards: outlines of letters are drawn as shapes, so that they can be stitched, cast or cut.

import { canvas, type Pen, pen } from './canvas';
import { clamp } from './core';
import { type FaceName, type Glyph, glyph, loadFace, outline } from './fonts';
import type { Face, Style, Vec4 } from './types';

// Lettering is drawn in units of 1500 by 1800, on as many pixels as the card needs: a small card gets a small sheet.
let fine = 1;
const scale = (w: number) => {
  fine = clamp(Math.ceil((((w / 1.26) * 1.6) / 1500) * 8) / 8, 0.375, 1);
  return fine;
};
const sheet = (clear = false): [HTMLCanvasElement, Pen] => {
  const c = canvas(1500 * fine, 1800 * fine),
    x = pen(c);
  if (!clear) {
    x.fillStyle = '#000';
    x.fillRect(0, 0, c.width, c.height);
  }
  x.scale(fine, fine);
  return [c, x];
};

export interface How {
  align?: 'l' | 'c' | 'r';
  /** Squeeze a longer line into this width. */
  max?: number;
  /** Space between letters. */
  tr?: number;
  /** Stretch upwards. */
  tall?: number;
  /** Thickness of an outline. */
  rim?: number;
}
/** A second line: what it says, size, base line. */
type Under = [text: string, size: number, y: number];

/** The font of figures and small print, also asked for letters that a font of a card lacks. */ let base: Face = [];
const faces: Partial<Record<FaceName, Face>> = {};

// Fonts of single cards are read when such a card is made.
const face = (k: FaceName): Face => (faces[k] ??= [...loadFace(k), ...base]);
const init = () => {
  if (!base.length) base = loadFace('inter-tight');
};
function shape(font: Face, s: string, tr = 0, scale = 1, out?: [Glyph, number][]) {
  let w = 0,
    top = 0,
    low = 0;
  for (const ch of s) {
    const g = glyph(font, ch);
    out?.push([g, w]);
    top = Math.max(top, -g.box[2] * scale);
    low = Math.max(low, g.box[3] * scale);
    w += g.width * scale + tr;
  }
  return { s, w: Math.max(scale * 1e-3, w - tr), top, low };
}
function measure(font: Face, s: string, tr = 0, scale = 1) {
  const out: [Glyph, number][] = [];
  const { w, top, low } = shape(font, s, tr, scale, out);
  return { out, w, top, low };
}
function line(out: [Glyph, number][], scale = 1) {
  const path = new Path2D();
  for (const [g, x] of out) path.addPath(outline(g, x * scale));
  return path;
}
// Writes a line at (X, Y = base line) in pixels; `max` squeezes a long one.
function write(
  x: Pen,
  font: Face,
  s: string,
  size: number,
  X: number,
  Y: number,
  { align = 'l', max = 1e9, tr = 0, tall = 1, rim = 0 }: How = {},
) {
  const t = measure(font, s, tr),
    k = Math.min(size, max / t.w);
  x.save();
  x.translate(X - (align === 'c' ? (t.w * k) / 2 : align === 'r' ? t.w * k : 0), Y);
  x.scale(k / 100, (k / 100) * tall);
  const all = line(t.out, 100);
  if (rim) {
    x.lineJoin = 'round';
    x.lineWidth = (rim * 200) / k;
    x.stroke(all);
  }
  x.fill(all);
  x.restore();
  return t.w * k;
}

// The name of a card: as large as its place allows, in one line or in two when that makes it larger. The place is [middle x, top, width, height] in pixels.
function sign(
  x: Pen | null,
  font: Face,
  s: string,
  [cx, y, w, h]: Vec4,
  { align = 'c', tr = 0, tall = 1, most = 1e9, rim = 0 }: How & { most?: number } = {},
) {
  const text = s.replace(/\s+/g, ' ');
  let first = shape(font, s, tr),
    second: typeof first | undefined,
    high = first.top + first.low,
    wide = first.w,
    k = Math.min(most, w / wide, h / high / tall);
  for (let i = text.indexOf(' '); i >= 0; i = text.indexOf(' ', i + 1)) {
    const a = shape(font, text.slice(0, i), tr),
      b = shape(font, text.slice(i + 1), tr),
      height = a.top + a.low + b.top + b.low + 0.1,
      width = Math.max(a.w, b.w),
      size = Math.min(most, w / width, h / height / tall);
    if (size > k * 1.12) {
      first = a;
      second = b;
      high = height;
      wide = width;
      k = size;
    }
  }
  let Y = y + (h - high * k * tall) / 2;
  for (const l of second ? [first, second] : [first]) {
    Y += l.top * k * tall;
    if (x) write(x, font, l.s, k, align === 'l' ? cx - w / 2 : cx, Y, { align, tr, tall, rim });
    Y += (l.low + 0.1) * k * tall;
  }
  return { size: k, w: wide * k, bottom: Y };
}

// The name alone, for materials that cut, stitch, paint or print it. `place` is [middle x, top, width, height] in card widths.
function title(name: string, kind: FaceName, place: Vec4, o: How & { most?: number; under?: Under | null } = {}) {
  const S = 1500,
    size = { ...o, most: (o.most || 9) * S },
    spot = place.map(v => v * S) as Vec4;

  const [c, x] = sheet();
  x.fillStyle = '#fff';
  const r = sign(x, face(kind), name, spot, size);
  if (o.under)
    write(
      x,
      face(kind),
      o.under[0],
      o.under[1] * S,
      place[0] * S - (o.align === 'l' ? (place[2] * S) / 2 : 0),
      o.under[2] * S,
      { align: o.align || 'c', max: place[2] * S },
    );
  return { im: c, w: r.w / S };
}
/** Width of a name in card widths, without drawing it. */
const widthOf = (name: string, kind: FaceName, place: Vec4) =>
  sign(null, face(kind), name, place.map(v => v * 1500) as Vec4, { most: 9 * 1500 }).w / 1500;
const FACES: Partial<Record<Style, FaceName>> = {
  foil: 'russo',
  enamel: 'jost',
  pearl: 'yeseva',
  patch: 'rubik',
  tile: 'jost',
  water: 'caveat',
  receipt: 'jetbrains-mono',
  glass: 'rubik',
  screen: 'jetbrains-mono',
  insert: 'russo',
  board: 'jetbrains-mono',
  graffiti: 'rubik',
  neon: 'jost',
};
const ready = (style: Style) => {
  const own = FACES[style];
  if (own) face(own);
  if (style === 'board') face('russo');
  if (style === 'graffiti') face('caveat');
};

export { base, face, init, line, measure, ready, scale, shape, sheet, sign, title, widthOf, write };
