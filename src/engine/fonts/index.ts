import inflate from 'tiny-inflate';
import { decodeBase64 } from '../../bytes';
import type { Face } from '../types';
import { FILES } from './files';
export type FaceName = keyof typeof FILES;

interface Point {
  x: number;
  y: number;
  on: boolean;
}
export interface Glyph {
  unit: number;
  width: number;
  box: [number, number, number, number];
  contours: Point[][];
  paths: Map<string, Path2D>;
}
function unpack([length, data]: readonly [number, string]) {
  const bytes = inflate(decodeBase64(data), new Uint8Array(length));
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  let i = 0;
  const u16 = () => {
    i += 2;
    return view.getUint16(i - 2, true);
  };
  const bound = () => {
    const value = u16();
    if (value) return (value - 32768) * (0.5 / unit);
    i += 8;
    return view.getFloat64(i - 8, true);
  };
  const delta = (mode: number) => (mode === 0 ? 0 : mode === 1 ? bytes[i++] : mode === 2 ? -bytes[i++] : u16() - 32768);
  const unit = u16(),
    glyphs = new Map<number, number | Glyph>();
  // Index the packed records. Only letters used on a card need point arrays and paths.
  while (i < length) {
    glyphs.set(u16(), i);
    i += view.getUint16(i, true);
  }
  return (code: number) => {
    const record = glyphs.get(code);
    if (typeof record !== 'number') return record;
    i = record;
    let end = record + u16();
    const width = u16() / unit,
      box: Glyph['box'] = [bound(), bound(), bound(), bound()];
    const contours: Point[][] = [];
    let x = 0,
      y = 0,
      points: Point[] = [];
    while (i < end) {
      const flag = bytes[--end];
      x += delta((flag >> 2) & 3);
      y -= delta(flag >> 4);
      points.push({ x, y, on: !!(flag & 1) });
      if (flag & 2) {
        contours.push(points);
        points = [];
      }
    }
    const g = { unit, width, box, contours, paths: new Map<string, Path2D>() };
    glyphs.set(code, g);
    return g;
  };
}
export function loadFace(name: FaceName): Face {
  const [latin, cyrillic] = FILES[name];
  let second: ReturnType<typeof unpack> | undefined;
  return [unpack(latin), code => (second ??= unpack(cyrillic))(code)];
}
export function glyph(font: Face, ch: string) {
  const code = ch.codePointAt(0)!;
  for (const part of font) {
    const g = part(code);
    if (g) return g;
  }
  return font[0](65535)!;
}
// Preserve rounding after placement, including half-way points between two controls.
export function outline(g: Glyph, offset = 0, size = 100, precision = 2) {
  const key = offset + ' ' + size + ' ' + precision;
  const hit = g.paths.get(key);
  if (hit) return hit;
  const scale = (1 / g.unit) * size;
  const pair = (p: Point, q = p) =>
    (offset + (p.x + q.x) * 0.5 * scale).toFixed(precision) + ' ' + ((p.y + q.y) * 0.5 * scale).toFixed(precision);
  let text = '';
  for (const points of g.contours) {
    const last = points[points.length - 1],
      first = points[0];
    text += 'M' + (last.on ? pair(last) : first.on ? pair(first) : pair(last, first));
    for (let i = 0; i < points.length; i++) {
      const p = points[i],
        next = points[(i + 1) % points.length];
      text += p.on ? 'L' + pair(p) : 'Q' + pair(p) + ' ' + (next.on ? pair(next) : pair(p, next));
    }
    text += 'Z';
  }
  const result = new Path2D(text);
  if (g.paths.size >= 16) g.paths.delete(g.paths.keys().next().value!);
  g.paths.set(key, result);
  return result;
}
