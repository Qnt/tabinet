// Small pictures that the bake reads: the stitch chart, the density of the page, the words of the stamp.

import { canvas, pen } from './canvas';
import { clamp, field, hash, rng } from './core';
import { outline } from './fonts';
import { board } from './layout';
import { base, measure, sheet, line as textPath } from './lettering';
import type { CardOf, Palette, Patch, Portrait } from './types';

// Cross-stitch chart, 40 by 48.
type Thread = 'ink' | 'a' | 'b' | 'c' | 'bg';
function chart(p: Portrait, pal: Palette, host: number, card: CardOf<'patch'>) {
  const nx = 40,
    ny = 48,
    BAND = 9,
    g = Array.from({ length: ny }, () => Array<Thread>(nx).fill('bg')),
    B = 5,
    mod = (a: number, n: number) => ((a % n) + n) % n,
    set = (x: number, y: number, c: Thread) => {
      x |= 0;
      y |= 0;
      if (c && x >= B && y >= B && x < nx - B && y < ny - B) g[y][x] = c;
    };
  const iw = nx - 2 * B,
    ih = ny - 2 * B - BAND,
    bs = board(p, true),
    px = (b: Patch) => [B + Math.round(b.x * iw), B + Math.round(b.y * ih), Math.round(b.w * iw), Math.round(b.h * ih)];
  for (let y = B; y < ny - B; y++)
    for (let x = B; x < nx - B; x++) if (mod(x + y, 6) === 0 && mod(x - y, 6) === 0) g[y][x] = 'c';
  let q = 0;
  for (const b of bs.filter(b => b.t === 't')) {
    const [x, y, w, h] = px(b),
      k = clamp(2 + Math.round(b.n / 9), 2, 5),
      odd = q++ % 2;
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const z =
            card.weave === 'zigzag'
              ? Math.abs(mod(i - (w >> 1), 2 * k) - k)
              : card.weave === 'check'
                ? mod(i, 2 * k) < k
                  ? 0
                  : 2
                : 0,
          v = mod(j + z, k + 3);
        set(
          x + i,
          y + j,
          v < 1
            ? 'ink'
            : v === 1
              ? odd
                ? 'b'
                : 'a'
              : v === 2
                ? odd
                  ? 'a'
                  : 'b'
                : v === 3 && k > 2
                  ? 'c'
                  : v === 5
                    ? 'a'
                    : v === 6
                      ? 'c'
                      : 'bg',
        );
      }
  }
  for (const b of bs.filter(b => b.t === 'h')) {
    const [x, y, w, h] = px(b),
      H = Math.max(5, Math.min(7, h | 1)),
      c = H >> 1;
    for (let j = 0; j < H; j++)
      for (let i = 0; i < w; i++) {
        const d = Math.abs(mod(i - (w >> 1) + c, 2 * c) - c) + Math.abs(j - c);
        set(x + i, y + j, d === 0 ? 'c' : d < c ? 'a' : d === c ? 'bg' : 'ink');
      }
  }
  bs.filter(b => b.t === 'x').forEach((b, i) => {
    const [x, y, w, h] = px(b),
      A = (host + i) % 2 ? 'b' : 'a';
    for (let j = 0; j < h; j++)
      for (let k = 0; k < w; k++) {
        const d = Math.abs(mod(k - (w >> 1) + 3, 6) - 3) + Math.abs(mod(j - (h >> 1) + 3, 6) - 3);
        set(x + k, y + j, d === 0 ? 'c' : d === 1 ? A : d === 3 ? 'c' : 'bg');
      }
  });
  const flower = (cx: number, cy: number, R: number, n: number, A: Thread, D: Thread) => {
    for (let j = -Math.ceil(R); j <= R; j++)
      for (let i = -Math.ceil(R); i <= R; i++) {
        const x = i,
          y = j,
          r = Math.hypot(x, y),
          a = Math.atan2(y, x),
          lf = Math.cos(n * a),
          v = r / (R * (0.92 + 0.13 * lf));
        if (v > 1) continue;
        set(
          Math.round(cx + i),
          Math.round(cy + j),
          v > 0.86
            ? 'ink'
            : v > 0.56
              ? lf > -0.35
                ? A
                : 'bg'
              : v > 0.46
                ? 'ink'
                : v > 0.24
                  ? lf < 0.2
                    ? D
                    : 'c'
                  : v > 0.12
                    ? 'ink'
                    : A,
        );
      }
  };
  bs.filter(b => b.t === 'm').forEach((b, i) => {
    const [x, y, w, h] = px(b),
      R = clamp(Math.max(Math.min(w, h) * 0.62, Math.sqrt(w * h) * 0.5), 4.4, 13.5);
    flower(
      clamp(x + (w - 1) / 2, B + R - 1, nx - B - R),
      clamp(y + (h - 1) / 2, B + R - 1, ny - B - R),
      R,
      R < 6 ? 4 : card.petals,
      i % 2 ? 'b' : 'a',
      i % 2 ? 'a' : 'b',
    );
  });
  for (const b of bs.filter(b => b.t === 'b')) {
    const [x, y, w, h] = px(b);
    flower(clamp(x + (w - 1) / 2, B + 3, nx - B - 4), clamp(y + (h - 1) / 2, B + 3, ny - B - 4), 3.3, 4, 'a', 'c');
  }
  for (let y = ny - B - BAND; y < ny - B; y++)
    for (let x = B; x < nx - B; x++) g[y][x] = y === ny - B - BAND ? 'a' : pal.dark ? 'bg' : 'ink'; // a plain band for the name, sewn over it
  const kind = { rhomb: 0, cross: 1, slant: 2 }[card.border];
  for (let y = 0; y < ny; y++)
    for (let x = 0; x < nx; x++) {
      const dx = Math.min(x, nx - 1 - x),
        dy = Math.min(y, ny - 1 - y),
        d = Math.min(dx, dy);
      if (d >= B) continue;
      const t = dx < dy ? Math.min(y, ny - 1 - y) : Math.min(x, nx - 1 - x),
        z = Math.abs(mod(t, 6) - 3);
      g[y][x] =
        d === B - 1
          ? 'ink'
          : d === 0
            ? 'a'
            : kind === 0
              ? z === d
                ? 'c'
                : z < d
                  ? 'b'
                  : 'a'
              : kind === 1
                ? z + Math.abs(d - 2) < 2
                  ? 'c'
                  : 'a'
                : mod(t + d, 4) < 2
                  ? 'a'
                  : 'b';
    }
  const c = canvas(nx, ny),
    x = pen(c);
  const map = { ink: pal.dark ? pal.ink : pal.ink, a: pal.a, b: pal.b, c: pal.c, bg: pal.paper };
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      x.fillStyle = map[g[j][i]];
      x.fillRect(i, j, 1, 1);
    }
  return c;
}
function density(p: Portrait) {
  const nx = 50,
    ny = 60,
    F = field(p, nx, ny, 3),
    c = canvas(nx, ny),
    x = pen(c),
    d = x.createImageData(nx, ny);
  for (let i = 0; i < nx * ny; i++) {
    d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = F.g[i] * 255;
    d.data[i * 4 + 3] = 255;
  }
  x.putImageData(d, 0, 0);
  const big = canvas(400, 480),
    y = pen(big);
  y.imageSmoothingQuality = 'high';
  y.filter = 'blur(5px)';
  y.drawImage(c, -8, -8, 416, 496);
  return big;
}
// Words of the postage stamp: red is printed text, green the postmark, blue the paper kept clean around letters.
interface Put {
  align?: 'l' | 'c' | 'r';
  max?: number;
  tr?: number;
  tall?: number;
  col?: string;
  halo?: number;
}
function print(name: string, p: Portrait, card: CardOf<'engraving'>) {
  const S = 1500,
    [c, x] = sheet(),
    RED = '#f00';
  x.globalCompositeOperation = 'lighter';
  x.lineJoin = 'round';
  const shape = (s: string, tr = 0) => {
    const t = measure(base, s, tr, 100);
    t.w = Math.max(1, t.w);
    return t;
  };
  // Puts a word at X, base line Y, `size` in card units; stretched vertically by `tall`.
  const put = (
    s: string,
    size: number,
    X: number,
    Y: number,
    { align = 'l', max = 1, tr = 0, tall = 1, col = RED, halo = 0 }: Put = {},
  ) => {
    const t = shape(s, tr),
      k = Math.min((size * S) / 100, (max * S) / t.w);
    x.save();
    x.translate(X * S - (align === 'c' ? (t.w * k) / 2 : align === 'r' ? t.w * k : 0), Y * S);
    x.scale(k, k * tall);
    const all = textPath(t.out);
    if (halo) {
      x.strokeStyle = '#00f';
      x.lineWidth = (halo * S) / k;
      x.stroke(all);
      x.fillStyle = '#00f';
      x.fill(all);
    }
    x.fillStyle = col;
    x.fill(all);
    x.restore();
    return { w: (t.w * k) / S, h: (t.top * k * tall) / S, k: (k * 100) / S };
  };
  const host = p.host,
    same = name.toLowerCase() === host,
    value = String(p.blocks.length),
    L = 0.075,
    R = 0.925;
  if (card.layout === 'halves') {
    const words = name.split(/\s+/),
      rows = words.length > 1 && words.length < 4 ? words : [name],
      size =
        Math.min(0.21, ...rows.map(r => (((0.85 * 100) / S) * S) / shape(r).w)) *
        (rows.length > 1 ? Math.min(1, 1.55 / rows.length) : 1);
    let y = 0.075;
    for (const r of rows) {
      y += size * 0.74;
      put(r, size, L, y, { max: 0.85 });
      y += size * 0.2;
    }
    put(host, 0.05, L, 0.488, { max: 0.66 });
    put(value, 0.11, R, 0.488, { align: 'r' });
  } else if (card.layout === 'centre') {
    put(name.toUpperCase(), 0.1, 0.5, 0.118, { align: 'c', max: 0.84, tr: 6 });
    put(same ? value : host, 0.052, 0.5, 1.125, { align: 'c', tr: 4, max: 0.84 });
  } else if (card.layout === 'full') {
    const n = [...name].length,
      t = shape(name);
    if (n <= 7)
      put(name, 2, 0.5, 0.3, {
        align: 'c',
        max: 0.86,
        tall: Math.min(1.7, 0.235 / ((0.86 / t.w) * t.top)),
        halo: 0.022,
      });
    else {
      x.save();
      x.translate(0.06 * S, 1.13 * S);
      x.rotate(-Math.PI / 2);
      const k = Math.min(0.19 / t.top, 1.06 / t.w);
      put(name, k * 100, 0, k * t.top, { halo: 0.02, max: 1.06, tall: Math.min(1.5, 0.17 / (k * t.top)) });
      x.restore();
    }
    put(host, 0.05, R, 1.125, { align: 'r', halo: 0.02, max: 0.8 });
  } else {
    const t = shape(name),
      k = Math.min(0.85 / t.w, 0.125 / t.top, 0.155 / (t.top + t.low)),
      base = 0.9 + (0.165 - k * (t.top + t.low)) / 2 + k * t.top;
    put(name, k * 100, L, base, { max: 0.85 });
    put(host, 0.052, L, 1.133, { max: 0.7 });
    put(value, 0.064, R, 1.133, { align: 'r' });
  }
  if (card.postmark === 'on') {
    // cancel: two rings, the address running around, the name across, waves to the side
    const rnd = rng(hash(host) + card.seed),
      cx = (0.74 + rnd() * 0.1) * S,
      cy = (0.2 + rnd() * 0.12) * S,
      r = 0.165 * S;
    x.save();
    x.translate(cx, cy);
    x.rotate(-0.42 + rnd() * 0.3);
    x.strokeStyle = x.fillStyle = '#0f0';
    x.lineWidth = 9;
    for (const q of [r, r * 0.62]) {
      x.beginPath();
      x.arc(0, 0, q, 0, 7);
      x.stroke();
    }
    const line = (host + ' \u2022 ').toUpperCase(),
      times = Math.max(1, Math.round(26 / line.length)),
      all = line.repeat(times),
      g = shape(all, 6),
      size = r * 0.24;
    [...all].forEach((_, i) => {
      const a = (g.out[i][1] / g.w) * Math.PI * 2;
      x.save();
      x.rotate(a);
      x.translate(0, -r * 0.73);
      x.fill(outline(g.out[i][0], 0, size));
      x.restore();
    });
    const m = shape(name),
      mk = Math.min((r * 1.02) / m.w, (r * 0.34) / m.top);
    x.save();
    x.scale(mk, mk);
    x.translate(-m.w / 2, m.top / 2);
    for (const [gl_, gx] of m.out) x.fill(outline(gl_, gx));
    x.restore();
    x.lineWidth = 10;
    for (let i = -2; i <= 2; i++) {
      x.beginPath();
      for (let u = 0; u <= 60; u++) {
        const X = -r * 1.06 - u * r * 0.034,
          Y = i * r * 0.3 + Math.sin(u * 0.32) * r * 0.07;
        u ? x.lineTo(X, Y) : x.moveTo(X, Y);
      }
      x.stroke();
    }
    x.restore();
  }
  return c;
}

export { chart, density, print };
