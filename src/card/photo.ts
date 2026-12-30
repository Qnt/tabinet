// The screenshot of the page: cut to the window's proportions, and the colour of the desk it lies on.
import { canvas, pen } from '../engine/canvas';
import { clamp } from '../engine/core';
import type { Tile, Vec3 } from '../engine/types';

const toHsl = ([r, g, b]: Vec3): Vec3 => {
  const M = Math.max(r, g, b),
    m = Math.min(r, g, b),
    l = (M + m) / 2,
    d = M - m;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = M === r ? ((g - b) / d + 6) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
};
const fromHsl = ([h, s, l]: Vec3) =>
  [0, 8, 4].map(n => {
    const k = (n + h * 12) % 12;
    return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  }) as Vec3;
const mix = (a: Vec3, b: Vec3, t: number) => a.map((v, i) => v + (b[i] - v) * t) as Vec3;
const luma = (c: Vec3) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;

// A quiet tone of the page's own accent colour.
function desk(px: Uint8ClampedArray): Vec3 {
  // Seven levels per channel, with the same insertion order for ties.
  const bins = new Map<number, { n: number; c: Vec3 }>();
  for (let i = 0; i < px.length; i += 4) {
    const r = px[i] / 255,
      g = px[i + 1] / 255,
      b = px[i + 2] / 255,
      key = Math.round(r * 6) * 49 + Math.round(g * 6) * 7 + Math.round(b * 6);
    let bin = bins.get(key);
    if (!bin) {
      bin = { n: 0, c: [0, 0, 0] };
      bins.set(key, bin);
    }
    bin.n++;
    bin.c[0] += r;
    bin.c[1] += g;
    bin.c[2] += b;
  }
  const all = [...bins.values()]
    .map(b => ({ w: (b.n * 4) / px.length, c: b.c.map(v => v / b.n) as Vec3 }))
    .sort((a, b) => b.w - a.w);
  const chroma = (c: Vec3) => Math.max(...c) - Math.min(...c),
    far = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const ground = all[0].c,
    acc: Vec3[] = [];
  const ranked = all
    .filter(o => chroma(o.c) > 0.16)
    .map(({ w, c }) => ({ c, score: w ** 0.35 * chroma(c) ** 1.2 }))
    .sort((a, b) => b.score - a.score);
  for (const { c } of ranked) {
    if (acc.every(o => far(o, c) > 0.36)) acc.push(c);
    if (acc.length === 4) break;
  }
  const grey = !acc.length;
  if (grey) acc.push([0.35, 0.37, 0.42]);
  while (acc.length < 4)
    acc.push(
      mix(
        acc[0],
        (
          [
            [1, 1, 1],
            [0, 0, 0],
            [0.6, 0.6, 0.65],
          ] as Vec3[]
        )[acc.length - 1],
        0.45,
      ),
    );
  const dark = luma(ground) < 0.42,
    own = chroma(ground) > 0.09,
    h = toHsl(own ? ground : acc[0]),
    shy = (c: Vec3) => {
      const [q, , l] = toHsl(c);
      return (q > 0.1 && q < 0.22 ? 2 : 0) + (own && Math.abs(q - h[0]) < 0.06 ? 1 : 0) + (l > 0.85 ? 1 : 0);
    },
    a0 = toHsl([...acc].sort((a, b) => shy(a) - shy(b))[0]);
  return fromHsl([grey ? 0 : a0[0], grey ? 0.04 : clamp(a0[1], 0.35, 0.72), dark ? 0.3 : 0.34]);
}
export function deskColour(photo: HTMLCanvasElement): Vec3 {
  const c = canvas(160, Math.round((160 * photo.height) / photo.width)),
    x = pen(c, true);
  x.drawImage(photo, 0, 0, c.width, c.height);
  return desk(x.getImageData(0, 0, c.width, c.height).data);
}

// Photo of the page cut to the window's proportions, with the blocks moved along.
export function cutPhoto(
  img: ImageBitmap | HTMLImageElement | HTMLCanvasElement,
  blocks: Tile[],
  aspect: number,
): { photo: HTMLCanvasElement; blocks: Tile[] } {
  const iw = img.width,
    ih = img.height,
    ia = iw / ih,
    w = ia > aspect ? ih * aspect : iw,
    h = ia > aspect ? ih : iw / aspect;
  const k = Math.min(1, 2048 / Math.max(w, h)),
    c = canvas(Math.round(w * k), Math.round(h * k));
  pen(c).drawImage(img, 0, 0, w, h, 0, 0, c.width, c.height);
  const kx = iw / w,
    ky = ih / h;
  const cut = blocks
    .map(([t, x, y, a, b]): Tile => {
      x *= kx;
      y *= ky;
      a *= kx;
      b *= ky;
      return [t, x, y, Math.min(a, 1 - x), Math.min(b, 1 - y)];
    })
    .filter(b => b[3] > 0.003 && b[4] > 0.003);
  return { photo: c, blocks: cut };
}

/**
 * The photo laid over a window of `w` by `h` with its top left corner in place, as the browser itself does when the window changes its size.
 * `from`: the window it was taken in, which the blocks belong to. What the photo does not reach continues its last row and column.
 */
export function refit(
  img: ImageBitmap,
  blocks: Tile[],
  from: { w: number; h: number; ratio: number },
  w: number,
  h: number,
): { photo: HTMLCanvasElement; blocks: Tile[] } {
  const k = from.ratio,
    c = canvas(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))),
    x = pen(c),
    iw = Math.min(img.width, c.width),
    ih = Math.min(img.height, c.height);
  x.drawImage(img, 0, 0);
  if (iw < c.width) x.drawImage(img, img.width - 1, 0, 1, ih, iw, 0, c.width - iw, ih);
  if (ih < c.height) x.drawImage(c, 0, ih - 1, c.width, 1, 0, ih, c.width, c.height - ih);
  const a = from.w / w,
    b = from.h / h;
  return {
    photo: c,
    blocks: blocks
      .map(([t, x, y, w, h]): Tile => [t, x * a, y * b, Math.min(w * a, 1 - x * a), Math.min(h * b, 1 - y * b)])
      .filter(v => v[3] > 0 && v[4] > 0),
  };
}
