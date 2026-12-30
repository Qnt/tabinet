// Where the parts of a page stand on a card, as numbers for the shaders.
import { type Circuit, circuit } from './circuit';
import { clamp, hash, masses, near, rng } from './core';
import { car, type Land, mountains } from './scenes';
import type { Card, CardOf, Palette, Patch, Portrait, Vec2, Vec3, Vec4 } from './types';

/** R holds a rectangle, circle or band in every four numbers, M its material, colour, angle and rounding. */
export interface Plan {
  R: number[];
  M: number[];
  n: number;
  bands?: number;
  land?: Land;
  map?: Circuit;
  /** Middle and half width of the processor. */
  main?: Vec2;
  side?: number;
}

// Page blocks on a 10 by 12 board, no overlaps; paragraphs are cut into rows.
function board(p: Portrait, full = false): Patch[] {
  const GX = 10,
    GY = 12,
    busy = Array.from({ length: GY }, () => Array(GX).fill(0)),
    out: Patch[] = [],
    ms = masses(p).filter(m => m.t !== 'p');
  if (ms.length < 3)
    ms.push({ t: 'm', x: 0.62, y: 0.3, w: 0.32, h: 0.3, n: 1 }, { t: 'b', x: 0.7, y: 0.85, w: 0.2, h: 0.08, n: 1 });
  const free = (x: number, y: number, w: number, h: number) => {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (busy[j][i]) return false;
    return true;
  };
  const order: Record<string, number> = { m: 0, h: 1, b: 2, t: 3 };
  for (const m of [...ms].sort((a, b) => order[a.t] - order[b.t])) {
    const x0 = clamp(Math.round(m.x * GX), 0, GX - 2),
      y0 = clamp(Math.round(m.y * GY), 0, GY - 2),
      w0 = clamp(Math.round(m.w * GX), 2, Math.min(m.t === 'm' ? 7 : 10, GX - x0)),
      h0 = clamp(Math.round(m.h * GY), m.t === 'm' ? 2 : 1, Math.min(m.t === 'm' ? 7 : 12, GY - y0));
    let best: Vec4 | null = null,
      score = 0;
    for (let y = y0; y < y0 + h0; y++)
      for (let x = x0; x < x0 + w0; x++)
        for (let h = 1; h <= y0 + h0 - y; h++)
          for (let w = 1; w <= x0 + w0 - x; w++)
            if (w * h > score && (w > 1 || h > 1 || m.t === 'b') && free(x, y, w, h)) {
              score = w * h;
              best = [x, y, w, h];
            }
    if (!best || (m.t === 'm' && score < 3)) continue;
    const [x, y, w, h] = best;
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) busy[j][i] = 1;
    out.push({ t: m.t, x, y, w, h, n: m.n, c: m.c });
  }
  if (full) {
    // Grow every block into the free space around it, then cover what is left with quiet panels.
    const area = (x: number, y: number, w: number, h: number) => {
      for (let j = y; j < y + h; j++)
        for (let i = x; i < x + w; i++) if (i < 0 || j < 0 || i >= GX || j >= GY || busy[j][i]) return false;
      return true;
    };
    const mark = (x: number, y: number, w: number, h: number) => {
      for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) busy[j][i] = 1;
    };
    for (let go = true; go; ) {
      go = false;
      for (const o of out)
        for (const [dx, dy, dw, dh, s] of [
          [1, 0, 1, 0, 'r'],
          [-1, 0, 1, 0, 'l'],
          [0, 1, 0, 1, 'd'],
          [0, -1, 0, 1, 'u'],
        ] as const) {
          const [x, y, w, h] =
            s === 'r'
              ? [o.x + o.w, o.y, 1, o.h]
              : s === 'l'
                ? [o.x - 1, o.y, 1, o.h]
                : s === 'd'
                  ? [o.x, o.y + o.h, o.w, 1]
                  : [o.x, o.y - 1, o.w, 1];
          const lim = o.t === 'm' ? 6 : o.t === 't' ? 6 : 5;
          if ((dw ? o.w : o.h) < (dh && o.t !== 'm' && o.t !== 't' ? 2 : lim) && area(x, y, w, h)) {
            mark(x, y, w, h);
            if (dx < 0) o.x--;
            if (dy < 0) o.y--;
            o.w += dw;
            o.h += dh;
            go = true;
          }
        }
    }
    for (let j = 0; j < GY; j++)
      for (let i = 0; i < GX; i++)
        if (!busy[j][i]) {
          let w = 1,
            h = 1;
          while (w < 4 && area(i, j, w + 1, 1)) w++;
          while (h < 3 && area(i, j, w, h + 1)) h++;
          mark(i, j, w, h);
          out.push({ t: 'x', x: i, y: j, w, h, n: 1, c: null });
        }
  }
  return out.map(o => ({ ...o, x: o.x / GX, y: o.y / GY, w: o.w / GX, h: o.h / GY }));
}
// The same board with every block grown into the free space around it, so that an almost empty page still fills its object.
const grown = (p: Portrait) => board(p, true).filter(b => b.t !== 'x');
// Enamel sunrise: rays are counted from the blocks, waves from the sections of the page.
function sunrise(p: Portrait, card: CardOf<'enamel'>): Plan {
  const w: { k: number; n: number }[] = [];
  for (const s of p.strips) {
    const k = s[1] > s[0] && s[1] > 0.15 ? 2 : s[0] > 0.12 ? 3 : 4,
      l = w[w.length - 1];
    if (l && l.k === k && l.n < 5) l.n++;
    else w.push({ k, n: 1 });
  }
  while (w.length > card.bands) {
    const i = w.reduce((q, l, i) => (l.n < w[q].n ? i : q), 0),
      x = w.splice(i, 1)[0];
    w[Math.min(i, w.length - 1)].n += x.n;
  }
  while (w.length < card.bands) {
    const i = w.reduce((q, l, i) => (l.n > w[q].n ? i : q), 0),
      h = w[i].n / 2;
    w.splice(i, 1, { k: w[i].k, n: h }, { k: 4, n: h });
  }
  const R: number[] = [],
    M: number[] = [],
    total = w.slice(0, -1).reduce((s, l) => s + 1 + l.n * 0.5, 0);
  let y = -0.055,
    last = -1; // the last band is a calm one, for the name
  w.forEach((l, i) => {
    let k = i === w.length - 1 ? 5 : l.k;
    while (k === last && k !== 5) k = 2 + ((k - 1) % 3);
    last = k;
    R.push(y, 0, 0, 0);
    M.push(k, 0, 0, 0);
    y -= (0.3 * (1 + l.n * 0.5)) / total;
  });
  while (R.length < 12) R.push(0);
  R[5] = card.sun;
  R[9] = card.swell;
  return { R, M, n: card.rays, bands: w.length };
}
// Hologram: rings start from the pictures of the page; without pictures, from its headlines and columns.
function ripples(p: Portrait, host: number, want: number, framed = false): Plan {
  const ms = masses(p),
    pick = ms
      .filter(m => m.t === 'm')
      .concat(
        ms.filter(m => m.t === 'h'),
        ms.filter(m => m.t === 't'),
        ms.filter(m => m.t === 'b'),
      ),
    out: Vec3[] = [];
  for (const m of pick) {
    const x = -0.42 + 0.84 * clamp(m.x + m.w / 2, 0.16, 0.84),
      y = 0.515 - 0.93 * clamp(m.y + m.h / 2, 0.16, 0.88),
      r = clamp(
        Math.sqrt(m.w * m.h) * (out.length ? 0.2 : 0.3),
        out.length ? 0.035 : 0.095,
        out.length ? 0.085 : 0.165,
      );
    if (out.length < want && out.every(o => Math.hypot(o[0] - x, o[1] - y) > o[2] + r + 0.07)) out.push([x, y, r]);
  }
  const rnd = rng(host);
  for (let i = 0; i < 400 && out.length < want; i++) {
    const x = (rnd() - 0.5) * 0.66,
      y = -0.33 + rnd() * 0.76,
      r = 0.04 + rnd() * 0.03;
    if (out.every(o => Math.hypot(o[0] - x, o[1] - y) > o[2] + r + (want > 4 ? 0.1 : 0.16))) out.push([x, y, r]);
  }
  if (framed)
    for (const o of out) {
      const r = o[2] * 1.45;
      o[0] = clamp(o[0], -0.39 + r, 0.39 - r);
      o[1] = clamp(0.49 - (0.49 - o[1]) * 0.86, -0.315 + r, 0.49 - r);
    } // flowers stay inside the frame and above the name
  return { R: out.flatMap(o => [...o, 0]), M: [], n: out.length };
}
// One solid piece per block; long paragraphs are cut into a few rows, `gap` is the space around a piece.
const KIND: Record<Patch['t'], number> = { m: 0, h: 1, t: 2, b: 3, x: 2, p: 2 };
function slabs(p: Portrait, pal: Palette, host: number, most: number, gap: number): Plan {
  const R: number[] = [],
    M: number[] = [],
    accent = { a: 2, b: 3, c: 4 };
  let k = 0;
  for (const b of grown(p)) {
    const t = KIND[b.t],
      rows = b.t === 't' ? clamp(Math.round((b.h * 12) / 2), 1, most) : 1;
    for (let i = 0; i < rows && R.length < 40 * 4; i++) {
      const h = b.h / rows,
        cut = rows > 1 && i === rows - 1 ? 0.7 : 1,
        w = b.w * cut;
      R.push(
        -0.42 + 0.84 * (b.x + w / 2),
        0.515 - 0.93 * (b.y + h * (i + 0.5)),
        Math.max(0.012, w * 0.42 - gap),
        Math.max(0.012, h * 0.465 - gap),
      );
      M.push(
        t,
        b.t === 'm'
          ? k++
            ? [3, 2, 4][k % 3]
            : accent[near(b.c, pal)] || 2
          : b.t === 'h' || b.t === 'b'
            ? 2
            : [3, 4, 1][(k++ + host) % 3],
        (hash(b.t + k + i + host) % 628) / 100,
        0,
      );
    }
  }
  return { R, M, n: R.length / 4 };
}
// The places on the last circuit board: a slider of another detail does not lay it out again.
let last: { site: Portrait; host: number; parts: number; map: Circuit } | null = null;
function parts(site: Portrait, host: number, parts: number): Circuit {
  if (!last || last.site !== site || last.host !== host || last.parts !== parts)
    last = { site, host, parts, map: circuit(board(site), host, parts) };
  return last.map;
}
function plan(p: Portrait, pal: Palette, host: number, card: Card): Plan {
  if (card.style === 'foil') return ripples(p, host, card.rings);
  if (card.style === 'pearl') return ripples(p, host, card.flowers, true);
  if (card.style === 'enamel') return sunrise(p, card);
  if (card.style === 'engraving') return slabs(p, pal, host, 1, 0.006);
  if (card.style === 'water') {
    const land = mountains(p, card, host),
      sun = land.peak > 0.5 ? 0.24 : 0.76;
    return {
      R: land.ridges.flatMap(r => [r.base, r.amp, 0, 0]),
      M: [(sun - 0.5) * 0.92, 0.445 - (host % 5) * 0.012, land.main, 0],
      n: land.ridges.length,
      land,
    };
  }
  if (card.style === 'insert') return car(card.car);
  if (card.style === 'board') {
    const map = parts(p, host, card.parts),
      at = ([x, y]: Vec2): Vec2 => [x / 1000 - 0.5, 0.6 - y / 1000],
      c = map.chips[0];
    return {
      R: map.lamps.flatMap(l => [...at(l), 0, 0]),
      M: [],
      n: map.lamps.length,
      map,
      main: at([c.x + c.w / 2, c.y + c.h / 2]),
      side: c.w / 1000,
    };
  }
  if (['receipt', 'glass', 'screen', 'graffiti', 'neon'].includes(card.style)) return { R: [], M: [], n: 0 };
  const R: number[] = [],
    M: number[] = [],
    X = -0.42,
    Y = 0.515,
    SX = 0.84,
    SY = 0.93,
    gap = 0.007;
  let k = 0,
    txt = 0;
  const add = (x: number, y: number, w: number, h: number, t: number, c: number, a: number, r: number) => {
    if (R.length < 48 * 4) {
      R.push(
        X + (x + w / 2) * SX,
        Y - (y + h / 2) * SY,
        Math.max(0.008, (w * SX) / 2 - gap),
        Math.max(0.008, (h * SY) / 2 - gap),
      );
      M.push(t, c, a, r);
    }
  };
  const accent = { a: 2, b: 3, c: 4 };
  for (const b of grown(p)) {
    const ang = (hash(b.t + k + host) % 628) / 100;
    if (b.t === 'm') {
      add(
        b.x,
        b.y,
        b.w,
        b.h,
        0,
        k ? [3, 2, 4][k % 3] : accent[near(b.c, pal)] || 2,
        ang,
        (host + k) % 3 === 0 && Math.abs(b.w * SX - b.h * SY) < 0.12 ? 1 : 0.22,
      );
      k++;
    } else if (b.t === 'h') add(b.x, b.y, b.w, b.h, 1, 2, ang, 0.2);
    else if (b.t === 'x')
      add(b.x, b.y, b.w, b.h, (host + R.length) % 3 ? 1 : 3, [0, 4, 3, 1][(hash('x' + R.length) + host) % 4], ang, 0.2);
    else if (b.t === 'b') add(b.x, b.y, b.w, b.h, 3, 2, ang, 1);
    else {
      const rows = clamp(Math.round(b.h * 12), 1, 12),
        per = rows >= 2 ? rows : 1,
        tone = txt++ % 2 ? 4 : 3;
      for (let i = 0; i < per; i++) {
        const last = i === per - 1 && per > 1,
          wob = b.w > 0.35 ? 1 - (hash(host + 'r' + i + txt) % 4) * 0.06 : 1;
        add(
          b.x,
          b.y + (b.h * i) / per,
          b.w * (last ? 0.6 : Math.round(wob * 20) / 20),
          b.h / per,
          2,
          (i + txt) % 5 === 4 ? 2 : tone,
          ang + i * 0.35,
          0.2,
        );
      }
    }
  }
  return { R, M, n: R.length / 4 };
}

export { board, plan };
