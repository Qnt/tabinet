// The page taken apart: its blocks, and the ground under them with the blocks painted out.
import { canvas, pen } from '../engine/canvas';
import { clamp } from '../engine/core';
import type { Tile, Vec3, Vec4 } from '../engine/types';

type Box = Tile;
/** The most blocks that travel to the card. */
export const MAX = 260;

function erase(im: ImageData, rects: Box[], keep: Box[] = []) {
  const { width: W, height: HH, data: d } = im;
  // The widest possible edge fits both scratch rows, reused across blocks.
  const upper = new Float32Array(W * 3),
    lower = new Float32Array(W * 3);
  for (const [, bx, by, bw, bh] of rects) {
    let x0 = clamp(Math.floor(bx * W) - 3, 0, W - 1),
      x1 = clamp(Math.ceil((bx + bw) * W) + 3, 0, W - 1),
      y0 = clamp(Math.floor(by * HH) - 3, 0, HH - 1),
      y1 = clamp(Math.ceil((by + bh) * HH) + 3, 0, HH - 1);
    // A caption next to a picture stops short of it, so that the picture's colours don't spread over the caption's place.
    for (const [, kx, ky, kw, kh] of keep) {
      const l = Math.floor(kx * W) - 2,
        r = Math.ceil((kx + kw) * W) + 2,
        t = Math.floor(ky * HH) - 2,
        b = Math.ceil((ky + kh) * HH) + 2,
        over = [y1 - t, b - y0, x1 - l, r - x0],
        least = Math.min(...over);
      if (least <= 0 || least > 24) continue;
      if (least === over[0]) y1 = t;
      else if (least === over[1]) y0 = b;
      else if (least === over[2]) x1 = l;
      else x0 = r;
    }
    if (x1 - x0 < 2 || y1 - y0 < 2) continue;
    // Each point takes the colours just outside the block, on the left and right, above and below.
    // A side that lies on something else, like the edge of a picture, is left out.
    const mean = (ax: number, ay: number, bx: number, by: number): Vec3 => {
      const s: Vec3 = [0, 0, 0];
      for (let i = 0; i < 24; i++) {
        const o = (Math.round(ay + ((by - ay) * i) / 23) * W + Math.round(ax + ((bx - ax) * i) / 23)) * 4;
        for (let k = 0; k < 3; k++) s[k] += d[o + k] / 24;
      }
      return s;
    };
    const side = [mean(x0, y0, x0, y1), mean(x1, y0, x1, y1), mean(x0, y0, x1, y0), mean(x0, y1, x1, y1)],
      apart = (a: Vec3, b: Vec3) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]),
      fair = side.map((a, i) => side.filter((b, j) => i !== j && apart(a, b) < 70).length);
    const most = Math.max(...fair),
      [okL, okR, okT, okB] = fair.map(n => n >= Math.min(1, most));
    const L = (y: number) => (y * W + x0) * 4,
      R = (y: number) => (y * W + x1) * 4,
      flat = !(okT || okB) ? 0 : !(okL || okR) ? 1 : x1 - x0 > (y1 - y0) * 4 ? 0.85 : 0.5;
    const edge = (y: number, o: Float32Array) => {
        const n = x1 - x0 + 1,
          k = 24;
        for (let i = 0; i < 3; i++) {
          let s = 0,
            c = 0;
          for (let q = -k; q < n + k; q++) {
            if (q + k < n && q + k >= 0) {
              s += d[(y * W + x0 + q + k) * 4 + i];
              c++;
            }
            if (q - k - 1 >= 0 && q - k - 1 < n) {
              s -= d[(y * W + x0 + q - k - 1) * 4 + i];
              c--;
            }
            if (q >= 0 && q < n) o[q * 3 + i] = s / Math.max(1, c);
          }
        }
        return o;
      },
      top = edge(y0, upper),
      low = edge(y1, lower);
    for (let y = y0 + 1; y < y1; y++) {
      const v = okT && okB ? (y - y0) / (y1 - y0) : okB ? 1 : 0,
        l = L(y),
        r = R(y);
      for (let q = x0 + 1; q < x1; q++) {
        const u = okL && okR ? (q - x0) / (x1 - x0) : okR ? 1 : 0,
          o = (y * W + q) * 4,
          t = (q - x0) * 3,
          k = flat;
        // Keep the arithmetic order for byte-identical rounding.
        d[o] = (d[l] * (1 - u) + d[r] * u) * (1 - k) + (top[t] * (1 - v) + low[t] * v) * k;
        d[o + 1] = (d[l + 1] * (1 - u) + d[r + 1] * u) * (1 - k) + (top[t + 1] * (1 - v) + low[t + 1] * v) * k;
        d[o + 2] = (d[l + 2] * (1 - u) + d[r + 2] * u) * (1 - k) + (top[t + 2] * (1 - v) + low[t + 2] * v) * k;
      }
    }
  }
}
// Lines of one paragraph are erased together, otherwise each takes its colour from the letters next to it.
function paragraphs(list: Box[], W: number, HH: number): Box[] {
  const out: Vec4[] = [];
  for (const [, x, y, w, h] of list) {
    let r: Vec4 = [x - 4 / W, y - 5 / HH, x + w + 4 / W, y + h + 5 / HH];
    for (let i = 0; i < out.length; i++) {
      const o = out[i];
      if (r[0] < o[2] && r[2] > o[0] && r[1] < o[3] && r[3] > o[1]) {
        r = [Math.min(r[0], o[0]), Math.min(r[1], o[1]), Math.max(r[2], o[2]), Math.max(r[3], o[3])];
        out.splice(i, 1);
        i = -1;
      }
    }
    out.push(r);
  }
  return out.map(
    (r): Box => [
      't',
      Math.max(0, r[0]),
      Math.max(0, r[1]),
      Math.min(1, r[2]) - Math.max(0, r[0]),
      Math.min(1, r[3]) - Math.max(0, r[1]),
    ],
  );
}
export function split(photo: HTMLCanvasElement, blocks: Tile[]) {
  const inside = (a: Tile, b: Tile) =>
    a[1] >= b[1] - 0.004 &&
    a[2] >= b[2] - 0.004 &&
    a[1] + a[3] <= b[1] + b[3] + 0.004 &&
    a[2] + a[4] <= b[2] + b[4] + 0.004;
  function outside(b: Box, i: number, all: Box[]) {
    for (let j = 0; j < i; j++) if (inside(b, all[j])) return false;
    return true;
  }
  const pics = blocks
    .filter(b => b[0] === 'm')
    .sort((a, b) => b[3] * b[4] - a[3] * a[4])
    .filter(outside);
  const rest = blocks.filter(b => b[0] !== 'm' && b[0] !== 'p'),
    small = rest.filter(outside);
  const noText = canvas(photo.width, photo.height),
    x = pen(noText, true);
  x.drawImage(photo, 0, 0);
  const im = x.getImageData(0, 0, photo.width, photo.height);
  erase(
    im,
    [
      ...paragraphs(
        small.filter(b => b[0] !== 'b'),
        photo.width,
        photo.height,
      ),
      ...small.filter(b => b[0] === 'b'),
    ],
    pics,
  );
  // putImageData copies the pixels. The second pass can keep working on the same buffer.
  x.putImageData(im, 0, 0);
  let bare = noText;
  if (pics.length) {
    erase(im, pics);
    bare = canvas(photo.width, photo.height);
    pen(bare, true).putImageData(im, 0, 0);
  }
  return {
    noText,
    bare,
    tiles: [...pics.map(b => ({ kind: 0, b })), ...small.map(b => ({ kind: 1, b }))].slice(0, MAX),
  };
}
