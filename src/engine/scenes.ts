// What the picture cards show: mountains, a receipt, a page behind glass, a computer screen, a gum insert.
// Everything is worked out from the portrait of the page.
import { canvas, pen } from './canvas';
import { clamp, field, hash, masses, rng } from './core';
import { base, face, type How, shape, sheet, sign, write } from './lettering';
import { address, qr } from './qr';
import type { CardOf, Field, Kind, Palette, Portrait } from './types';

// ---------- mountains ----------
// Up to five ridges, far to near. Each one is drawn from its own part of the page: blocks push the ridge up where they stand, pictures most of all.
// Heights are kept from 0 to 1 in rows of a small picture; `ridges` says where 0 is and how much 1 adds, in card units.
interface Ridge {
  base: number;
  amp: number;
  mean: number;
  g: number[];
}
export interface Land {
  im: HTMLCanvasElement;
  ridges: Ridge[];
  /** The highest ridge and where its peak stands. */
  main: number;
  peak: number;
}

function mountains(p: Portrait, card: CardOf<'water'>, host: number): Land {
  const NX = 512,
    n = card.ridges,
    rnd = rng(host + 3),
    c = canvas(NX, 8),
    x = pen(c),
    ms = masses(p),
    out = [],
    img = x.createImageData(NX, 8),
    main = ms.find(m => m.t === 'm') || ms[0] || { x: 0.3, y: 0.2, w: 0.3, h: 0.3 },
    peakAt = clamp(main.x + main.w / 2, 0.18, 0.82),
    at = Math.min(1, n - 2);
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1),
      near = i === n - 1,
      tops = [],
      from = i / n - 0.12,
      to = (i + 1) / n + 0.12;
    for (const m of ms)
      if (m.y + m.h > from && m.y < to && m.t !== 'p')
        tops.push([m.x + m.w / 2, 0.12 + m.w * 0.35, { m: 1, h: 0.75, b: 0.5, t: 0.6 }[m.t] * (0.55 + 0.45 * rnd())]);
    while (tops.length < 3 + i) tops.push([rnd(), 0.1 + rnd() * 0.16, 0.35 + rnd() * 0.45]);
    if (i === at) tops.push([peakAt, 0.3, 1.55]);
    // Rough outline by halving: every step adds smaller teeth.
    let teeth = [rnd(), rnd()];
    for (let k = 0, a = 0.5; k < 8; k++, a *= 0.54) {
      const q = [];
      for (let j = 0; j < teeth.length - 1; j++) q.push(teeth[j], (teeth[j] + teeth[j + 1]) / 2 + (rnd() - 0.5) * a);
      q.push(teeth[teeth.length - 1]);
      teeth = q;
    }
    const h = [];
    for (let j = 0; j < NX; j++) {
      const X = j / (NX - 1);
      let v = 0;
      for (const [a, w, k] of tops) {
        const d = Math.abs(X - a) / w,
          soft = Math.exp(-d * d * 1.6),
          sharp = Math.max(0, 1 - d * 0.8);
        v = Math.max(v, k * (soft + (sharp - soft) * card.sharp));
      }
      const q = X * (teeth.length - 1),
        a = Math.floor(q),
        f = q - a;
      h.push(v + (teeth[a] + ((teeth[a + 1] ?? teeth[a]) - teeth[a]) * f) * (near ? 0.22 : 0.16 + 0.44 * card.sharp));
    }
    const lo = Math.min(...h),
      hi = Math.max(...h),
      g = h.map(v => (v - lo) / Math.max(1e-6, hi - lo)),
      amp = i === at ? 0.31 : 0.2 - 0.1 * t,
      base = 0.12 - 0.36 * t ** 0.85 - (i === at ? 0.02 : 0);
    g.forEach((v, j) => {
      const o = (i * NX + j) * 4;
      img.data[o] = img.data[o + 1] = img.data[o + 2] = v * 255;
      img.data[o + 3] = 255;
    });
    out.push({ base, amp, mean: base + (amp * g.reduce((q, v) => q + v, 0)) / NX, g });
  }
  x.putImageData(img, 0, 0);
  return { im: c, ridges: out, main: at, peak: peakAt };
}
// Red: the name, written with a brush, green: firs on the nearest ridge, one for every few blocks of the page.
function brushwork(p: Portrait, card: CardOf<'water'>, name: string, host: number, land: Land) {
  const S = 1500,
    [c, x] = sheet(),
    rnd = rng(host + 21),
    near = land.ridges[land.ridges.length - 1];
  x.globalCompositeOperation = 'lighter';
  if (card.caption !== 'off') {
    x.fillStyle = '#f00';
    const two = card.caption === 'address';
    sign(x, face('caveat'), name, [S / 2, (two ? 0.945 : 0.96) * S, 0.8 * S, (two ? 0.125 : 0.165) * S], {
      most: 0.21 * S,
    });
    if (two) write(x, face('caveat'), p.host, 0.072 * S, S / 2, 1.136 * S, { align: 'c', max: 0.8 * S });
  }
  x.fillStyle = '#0f0';
  const groups: number[] = [];
  for (let i = 0; i < card.trees; i++) groups.push(rnd() < 0.5 ? -0.44 + rnd() * 0.32 : 0.12 + rnd() * 0.32);
  for (const X of groups) {
    const k = clamp(Math.round(((X + 0.47) / 0.94) * 511), 0, 511),
      y0 = near.base + near.amp * near.g[k] - 0.012,
      h = 0.045 + rnd() * 0.075,
      X1 = (X + 0.5) * S,
      Y1 = (0.6 - y0) * S,
      H = h * S;
    x.save();
    x.translate(X1, Y1);
    x.rotate((rnd() - 0.5) * 0.06);
    x.beginPath();
    const steps = 7 + Math.floor(rnd() * 3),
      side = (d: number) => {
        const q = [];
        for (let i = 1; i <= steps; i++) {
          const u = i / steps,
            w = H * 0.23 * u ** 0.85 * (0.75 + rnd() * 0.5);
          q.push([d * w, -H * (1 - u) + H * 0.02 * rnd()], [d * w * 0.42, -H * (1 - u) - H * 0.035]);
        }
        return q;
      };
    x.moveTo(0, -H * 1.04);
    for (const [a, b] of side(1)) x.lineTo(a, b);
    x.lineTo(H * 0.03, H * 0.12);
    x.lineTo(-H * 0.03, H * 0.12);
    for (const [a, b] of side(-1).reverse()) x.lineTo(a, b);
    x.closePath();
    x.fill();
    x.restore();
  }
  return c;
}
// ---------- the page as a coloured picture, for everything that is seen out of focus ----------
function view(p: Portrait, pal: Palette, vivid: boolean) {
  const w = 256,
    h = 308,
    c = canvas(w, h),
    x = pen(c),
    order = { p: 0, t: 1, h: 2, b: 3, m: 4 };
  let g = x.createLinearGradient(0, 0, w * 0.4, h),
    k = 0,
    q = 0;
  g.addColorStop(0, pal.paper);
  g.addColorStop(1, vivid ? mix(pal.paper, pal.c, 0.45) : mix(pal.paper, pal.c, 0.2));
  x.fillStyle = g;
  x.fillRect(0, 0, w, h);
  const ms = masses(p);
  if (vivid) {
    const m = ms.find(m => m.t === 'm') || ms[0] || { x: 0.4, y: 0.2, w: 0.2, h: 0.2 },
      cx = (m.x + m.w / 2) * w,
      cy = (m.y + m.h / 2) * h;
    g = x.createRadialGradient(cx, cy, 0, cx, cy, w * 0.75);
    g.addColorStop(0, pal.a);
    g.addColorStop(1, pal.a + '00');
    x.globalAlpha = pal.dark ? 0.5 : 0.35;
    x.fillStyle = g;
    x.fillRect(0, 0, w, h);
    x.globalAlpha = 1;
  }
  for (const m of [...ms].sort((a, b) => order[a.t] - order[b.t])) {
    const X = m.x * w,
      Y = m.y * h,
      W = Math.max(6, m.w * w),
      H = Math.max(6, m.h * h);
    if (m.t === 'm') {
      x.fillStyle = [pal.a, pal.b, pal.c][k++ % 3];
      x.beginPath();
      x.ellipse(X + W / 2, Y + H / 2, Math.max(W / 2, 12), Math.max(H / 2, 12), 0, 0, 7);
      x.fill();
      continue;
    }
    x.fillStyle =
      m.t === 'h'
        ? pal.ink
        : m.t === 'b'
          ? pal.a
          : m.t === 't'
            ? mix(pal.paper, vivid ? [pal.b, pal.c][q++ % 2] : pal.ink, vivid ? 0.7 : 0.35)
            : mix(pal.paper, pal.b, 0.3);
    if (m.t === 't' && !vivid) for (let y = 0; y < H; y += 9) x.fillRect(X, Y + y, W * (y + 9 >= H ? 0.6 : 1), 6);
    else x.fillRect(X, Y, W, H);
  }
  if (vivid) {
    const s = canvas(w, h),
      y = pen(s);
    y.filter = 'blur(5px)';
    y.drawImage(c, -8, -8, w + 16, h + 16);
    return s;
  }
  return c;
}
const mix = (a: string, b: string, t: number) =>
  '#' +
  [1, 3, 5]
    .map(i =>
      Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');

// ---------- words on the receipt and on the screen ----------
type Words = Record<
  Kind | 'item' | 'qty' | 'sum' | 'total' | 'long' | 'screens' | 'colours' | 'ready' | 'type',
  string
> & {
  open: string[];
};
// The product speaks English on every site; only the name and the address stay as the site writes them.
const WORDS: Words = {
  m: 'Pictures',
  h: 'Headings',
  t: 'Text',
  b: 'Buttons',
  p: 'Panels',
  item: 'ITEM',
  qty: 'QTY',
  sum: 'K PX',
  total: 'TOTAL',
  long: 'Length',
  screens: 'screens',
  colours: 'Colors',
  open: ['Scan to open', 'the page'],
  ready: 'READY',
  type: 'TYPE',
};
const number = (v: number, d = 0) => {
  const [a, b] = v.toFixed(d).split('.'),
    g = a.replace(/\B(?=(\d{3})+$)/g, ',');
  return b ? g + '.' + b : g;
};
// What the page consists of: sort, how many, area in thousands of pixels.
function bill(p: Portrait) {
  const out = [];
  for (const t of ['m', 'h', 't', 'b', 'p'] as const) {
    const b = p.blocks.filter(b => b[0] === t);
    if (b.length)
      out.push({
        t,
        n: b.length,
        lines: b.reduce((s, b) => s + b[6], 0),
        px: Math.max(0.1, Math.round(b.reduce((s, b) => s + b[3] * p.vw * b[4] * p.vh, 0) / 100) / 10),
      });
  }
  return out;
}
// Red: printed by heat, green: the marker or the coloured edge of the roll, blue: the code, always printed firmly.
function receipt(p: Portrait, card: CardOf<'receipt'>, name: string, pal: Palette) {
  const S = 1500,
    [c, x] = sheet(),
    mono = face('jetbrains-mono'),
    w = WORDS,
    L = 0.15 * S,
    R = 0.85 * S,
    W = R - L,
    items = bill(p),
    short = card.picture === 'off';
  x.globalCompositeOperation = 'lighter';
  const code = qr(address(p)),
    n = code ? code.length : 0,
    cell = Math.round((n > 41 ? 520 : 460) / n),
    Q = n * cell,
    fs = 68,
    end = 1.146 * S;
  // Everything but the picture has a fixed height; the picture, or larger lettering without it, takes the rest.
  const rest = end - 0.062 * S - (Q + 44) - 170 - 76 - 74 - items.length * 80 - 150,
    pic = short || rest < 110 ? 0 : Math.min(rest - 30, 420),
    air = pic ? Math.max(0, rest - 30 - pic) : rest,
    loose = Math.min(26, (air * 0.5) / (items.length + 1)),
    row = 80 + loose;
  let y = 0.062 * S + (pic ? 0 : 10);
  const text = (s: string, size: number, o?: How) =>
      write(x, mono, s, size, o && o.align === 'r' ? R : o && o.align === 'c' ? S / 2 : L, y, o),
    rule = () => {
      for (let i = 0; i < 36; i++) x.fillRect(L + (W * i) / 36, y, (W / 36) * 0.6, 6);
    };
  x.fillStyle = '#f00';
  if (pic) {
    // the page in dots, the way a till prints a logo
    const nx = 108,
      u = W / nx,
      ny = Math.round(pic / u),
      s = canvas(nx, ny),
      q = pen(s, true),
      m = view(p, pal, false);
    q.imageSmoothingQuality = 'high';
    const crop = (m.width / nx) * ny;
    q.drawImage(m, 0, m.height * 0.04, m.width, crop, 0, 0, nx, ny);
    const d = q.getImageData(0, 0, nx, ny).data,
      B = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
    let lo = 255,
      hi = 0;
    const g = [];
    for (let i = 0; i < nx * ny; i++) {
      const v = d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11;
      g.push(v);
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    for (let i = 0; i < nx * ny; i++) {
      const X = i % nx,
        Y = (i / nx) | 0,
        v = ((g[i] - lo) / Math.max(1, hi - lo)) * 0.92 + 0.04;
      if (v < (B[(Y % 4) * 4 + (X % 4)] + 0.5) / 16) x.fillRect(L + X * u, y + Y * u, u * 1.02, u * 1.02);
    }
    y += pic + 30;
  }
  // Tills print a heading in the same letters, only twice as high.
  const high = 158 + (pic ? 0 : Math.min(120, air * 0.45));
  {
    const q = shape(mono, name, -0.02);
    sign(x, mono, name, [S / 2, y, W, high], { tall: clamp((high * q.w) / (W * (q.top + q.low)), 1, 1.5), tr: -0.02 });
  }
  y += high + 66;
  text(p.host, 56, { align: 'c', max: W });
  y += 22;
  rule();
  y += 66;
  text(w.item, 48);
  write(x, mono, w.qty, 48, L + W * 0.64, y, { align: 'r' });
  text(w.sum, 48, { align: 'r' });
  y += row - 4;
  let sum = 0;
  for (const i of items) {
    sum += i.px;
    text(w[i.t], fs);
    write(x, mono, String(i.t === 't' ? i.lines : i.n), fs, L + W * 0.64, y, { align: 'r' });
    text(number(i.px, 1), fs, { align: 'r', max: W * 0.33 });
    y += row;
  }
  y += -row + 26;
  rule();
  y += 116;
  const ty = y;
  text(w.total, 118);
  text(number(sum, 1), 118, { align: 'r', max: W * 0.6 });
  y += 40;
  // The code stands at the right edge, the last lines beside it.
  const top = end - Q,
    qx = R - Q;
  x.fillStyle = '#00f';
  if (code)
    code.forEach((r, j) => {
      for (let i = 0; i < n; i++)
        if (r[i]) {
          let k = i;
          while (k < n && r[k]) k++;
          x.fillRect(qx + i * cell, top + j * cell, (k - i) * cell, cell);
          i = k;
        }
    });
  x.fillStyle = '#f00';
  const side = W - Q - cell * 4;
  y = top + 38;
  const gap = (Q - 38 - 62) / 5,
    pair = (a: string, b: string) => {
      text(a, 52, { max: side });
      y += 70;
      text(b, 74, { max: side });
      y += Math.max(70, gap);
    };
  pair(w.long, number(p.full || 1, 1) + ' ' + w.screens);
  pair(w.colours, String((p.colors || []).length || (p.pix || []).length));
  w.open.forEach((s, i) => {
    y = end - (w.open.length - 1 - i) * 60 - 2;
    text(s, 52, { max: side });
  });
  x.fillStyle = '#0f0';
  if (card.accent === 'marker') {
    const rnd = rng(hash(p.host) + card.seed),
      a = (rnd() - 0.5) * 0.02;
    x.save();
    x.translate(S / 2, ty - 42);
    x.rotate(a);
    x.beginPath();
    x.moveTo(-W * 0.53, -62);
    for (let i = 0; i <= 12; i++) x.lineTo(-W * 0.53 + (W * 1.06 * i) / 12, -62 + rnd() * 9);
    for (let i = 12; i >= 0; i--) x.lineTo(-W * 0.53 + (W * 1.06 * i) / 12, 60 + rnd() * 9);
    x.fill();
    x.restore();
  }
  if (card.accent === 'edge') for (const X of [0.108, 0.877]) x.fillRect(X * S, 0, 0.015 * S, 1800);
  return c;
}

// Stretches the density to the full range, so that an even page has hills too.
const level = (F: Field) => {
  const lo = Math.min(...F.g),
    k = 1 / Math.max(0.12, Math.max(...F.g) - lo);
  return { at: (x: number, y: number) => clamp((F.at(x, y) - lo) * k, 0, 1) };
};
// Red: lines and letters, green: the second colour, blue: dim areas.
function screen(p: Portrait, card: CardOf<'screen'>, name: string) {
  const W = 1000,
    H = 1075,
    c = canvas(W, H),
    x = pen(c),
    mono = face('jetbrains-mono'),
    w = WORDS,
    P = 64,
    up = (s: string) => s.toUpperCase(),
    M = '#f00',
    A = '#0f0',
    D = '#00f';
  x.fillStyle = '#000';
  x.fillRect(0, 0, W, H);
  x.lineWidth = 3;
  x.lineJoin = 'round';
  const col = (k: string) => {
      x.fillStyle = x.strokeStyle = k;
    },
    text = (s: string, size: number, X: number, Y: number, o?: How) => write(x, mono, s, size, X, Y, o),
    line = (...q: number[]) => {
      x.beginPath();
      for (let i = 0; i < q.length; i += 2) i ? x.lineTo(q[i], q[i + 1]) : x.moveTo(q[i], q[i + 1]);
      x.stroke();
    },
    items = bill(p);
  // Head line: the name on a dim bar.
  col(D);
  x.fillRect(P, 40, W - 2 * P, 142);
  col(M);
  x.fillRect(P, 40, 16, 142);
  sign(x, mono, up(name), [W / 2 + 14, 58, W - 2 * P - 64, 106], { align: 'l' });
  text(up(p.host), 50, P, 244, { max: W - 2 * P });
  const top = 280,
    bottom = card.view === 'table' ? H - 96 : 690,
    box = (a: number, b: number, X: number, Y: number) => {
      line(a, b + 34, a, b, a + 34, b);
      line(X - 34, b, X, b, X, b + 34);
      line(a, Y - 34, a, Y, a + 34, Y);
      line(X - 34, Y, X, Y, X, Y - 34);
    };
  if (card.view === 'terrain') {
    // The page seen as a landscape: the denser a place, the higher it stands. Far rows first, every row hides what is behind it.
    const nx = 34,
      ny = 26,
      F = level(field(p, nx + 1, ny + 1, 2)),
      at = (i: number, j: number): [number, number] => {
        const z = j / ny,
          k = 0.5 + 0.72 * z * z;
        return [
          W / 2 + (i / nx - 0.5) * (W - 2 * P) * k * 0.98,
          top + 150 + (bottom - top - 160) * z ** 1.25 - F.at(i / nx, j / ny) * card.relief * (90 + 90 * z),
        ];
      };
    x.save();
    x.beginPath();
    x.rect(P, top, W - 2 * P, bottom - top);
    x.clip();
    col(D);
    for (let i = 1; i < 6; i++) line(P, top + i * 26, W - P, top + i * 26);
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const a = at(i, j),
          b = at(i + 1, j),
          d = at(i + 1, j + 1),
          e = at(i, j + 1),
          v = F.at((i + 0.5) / nx, (j + 0.5) / ny);
        x.beginPath();
        x.moveTo(...a);
        x.lineTo(...b);
        x.lineTo(...d);
        x.lineTo(...e);
        x.closePath();
        x.fillStyle = v > 0.5 ? 'rgb(0,0,' + Math.round(v * 150) + ')' : '#000';
        x.fill();
        x.lineWidth = 1.3 + (1.6 * j) / ny;
        x.strokeStyle = v > 0.72 ? '#0f0' : `rgb(${Math.round(120 + (135 * j) / ny)},0,0)`;
        x.stroke();
      }
    x.restore();
    x.lineWidth = 3;
    col(M);
    const m = masses(p).find(m => m.t === 'm') || masses(p)[0];
    if (m) {
      const [X, Y] = at(clamp(m.x + m.w / 2, 0.1, 0.9) * nx, clamp(m.y + m.h / 2, 0.05, 0.8) * ny),
        s = 54;
      col(A);
      line(X, Y - 14, X, top + 78);
      x.fillStyle = '#000';
      x.fillRect(X - s, top + 14, 2 * s, 64);
      x.strokeRect(X - s, top + 14, 2 * s, 64);
      col(A);
      text(up(w[m.t]).slice(0, 3), 46, X, top + 66, { align: 'c' });
    }
    col(M);
    box(P, top, W - P, bottom);
  } else if (card.view === 'plan') {
    col(M);
    box(P, top, W - P, bottom);
    const X0 = P + 40,
      Y0 = top + 30,
      WW = W - 2 * P - 80,
      HH = bottom - top - 60;
    col(D);
    for (let i = 0; i <= 12; i++) line(X0 + (WW * i) / 12, Y0, X0 + (WW * i) / 12, Y0 + HH);
    for (let i = 0; i <= 7; i++) line(X0, Y0 + (HH * i) / 7, X0 + WW, Y0 + (HH * i) / 7);
    for (const b of masses(p).filter(b => b.t !== 'p')) {
      const X = X0 + b.x * WW,
        Y = Y0 + Math.min(0.97, b.y) * HH,
        w1 = Math.max(20, b.w * WW),
        h1 = Math.max(16, Math.min(1 - b.y, b.h) * HH);
      x.fillStyle = '#000';
      x.fillRect(X, Y, w1, h1);
      col(b.t === 'm' ? A : M);
      x.strokeRect(X, Y, w1, h1);
      if (b.t === 'm') {
        line(X, Y, X + w1, Y + h1);
        line(X + w1, Y, X, Y + h1);
      } else if (b.t === 't') for (let y = Y + 14; y < Y + h1 - 6; y += 14) line(X + 10, y, X + w1 - 10, y);
      else x.fillRect(X + 6, Y + 6, Math.max(2, w1 - 12), Math.max(2, h1 - 12));
      if (w1 > 110 && h1 > 60) {
        x.fillStyle = '#000';
        x.fillRect(X + 8, Y + 8, 100, 48);
        col(b.t === 'm' ? A : M);
        text(up(w[b.t]).slice(0, 3), 46, X + 14, Y + 48);
      }
    }
  } else {
    const cols = [P, 400, 562, 724, 886].map((v, i) => (i ? v + 50 : v)),
      b = [...p.blocks].sort((a, b) => a[2] - b[2]),
      rows = Math.min(b.length, 10);
    let y = top + 44;
    col(A);
    [w.type, 'X', 'Y', 'W', 'H'].forEach((s, i) => text(s, 50, cols[i], y, { align: i ? 'r' : 'l' }));
    y += 22;
    col(M);
    line(P, y, W - P, y);
    y += 58;
    for (let i = 0; i < rows; i++, y += 60) {
      const q = b[Math.floor((i * b.length) / rows)];
      col(q[0] === 'm' ? A : M);
      text(up(w[q[0]]), 50, cols[0], y, { max: 260 });
      [q[1] * p.vw, q[2] * p.vh, q[3] * p.vw, q[4] * p.vh].forEach((v, k) =>
        text(String(Math.round(v)).padStart(4, '0'), 50, cols[k + 1], y, { align: 'r' }),
      );
    }
  }
  if (card.view !== 'table') {
    // Readings: what the page consists of, and its density from top to bottom in bars.
    let y = bottom + 58;
    col(M);
    const y0 = y - 38;
    for (const i of items.slice(0, 5)) {
      text(up(w[i.t]), 50, P, y, { max: 290 });
      text(String(i.t === 't' ? i.lines : i.n).padStart(3, '0'), 50, W / 2 - 20, y, { align: 'r' });
      y += 57;
    }
    const X = W / 2 + 40,
      WW = W - P - X,
      n = p.strips.length || 1,
      HH = 236;
    const sums = p.strips.map(s => s[0] * 0.8 + s[1]),
      most = Math.max(0.2, ...sums);
    p.strips.forEach((s, i) => {
      const v = clamp(sums[i] / most, 0.03, 1),
        h = v * HH;
      col(s[1] > s[0] ? A : M);
      x.fillRect(X + (WW * i) / n, y0 + HH - h, (WW / n) * 0.66, h);
    });
    col(M);
    line(X, y0 + HH + 10, X + WW, y0 + HH + 10);
  }
  col(M);
  const fw = write(x, mono, w.ready, 46, P, H - 34, { max: 560 });
  x.fillRect(P + fw + 18, H - 70, 26, 40);
  text(number(p.full || 1, 1) + ' ' + up(w.screens), 46, W - P, H - 34, { align: 'r', max: 260 });
  return c;
}
// ---------- gum insert ----------
// Side outlines of the cars, nose to the right, in metres: body and cabin. Both are convex, so a few planes describe them.
interface Outline {
  body: number[][];
  cabin: number[][];
  wide: number;
  belt: number;
  roof: number;
  wheels: number[];
}
const CARS: Record<CardOf<'insert'>['car'], Outline> = {
  coupe: {
    body: [
      [2.12, 0.2],
      [2.24, 0.42],
      [2.17, 0.585],
      [0.8, 0.835],
      [-1.0, 0.94],
      [-2.12, 0.93],
      [-2.22, 0.78],
      [-2.12, 0.26],
      [-1.9, 0.2],
    ],
    cabin: [
      [0.98, 0.77],
      [-0.02, 1.145],
      [-0.72, 1.155],
      [-1.85, 0.88],
    ],
    wide: 0.97,
    belt: 0.6,
    roof: 0.8,
    wheels: [1.38, -1.28, 0.315],
  },
  sedan: {
    body: [
      [2.16, 0.24],
      [2.26, 0.42],
      [2.22, 0.72],
      [1.0, 0.9],
      [-1.4, 0.95],
      [-2.18, 0.94],
      [-2.27, 0.62],
      [-2.16, 0.28],
      [-1.9, 0.24],
    ],
    cabin: [
      [1.1, 0.86],
      [0.34, 1.385],
      [-0.92, 1.395],
      [-1.62, 0.9],
    ],
    wide: 0.87,
    belt: 0.66,
    roof: 0.76,
    wheels: [1.36, -1.26, 0.315],
  },
  jeep: {
    body: [
      [1.94, 0.46],
      [2.04, 0.62],
      [2.0, 1.06],
      [0.92, 1.14],
      [-1.0, 1.15],
      [-1.98, 1.14],
      [-2.06, 0.9],
      [-2.02, 0.5],
      [-1.8, 0.46],
    ],
    cabin: [
      [1.0, 1.08],
      [0.6, 1.76],
      [-1.9, 1.8],
      [-2.03, 1.08],
    ],
    wide: 0.9,
    belt: 0.84,
    roof: 0.82,
    wheels: [1.24, -1.24, 0.395],
  },
};
const planes = (pts: number[][]) =>
  pts.map(([z, y], i) => {
    const [z2, y2] = pts[(i + 1) % pts.length],
      a = y - y2,
      b = z2 - z,
      l = Math.hypot(a, b) || 1;
    return [-a / l, -b / l, -(a * z + b * y) / l, 0];
  });
const car = (kind: CardOf<'insert'>['car']) => {
  const c = CARS[kind],
    body = planes(c.body),
    cabin = planes(c.cabin);
  return {
    R: [...body, ...cabin].flat(),
    M: [
      c.wide,
      c.belt,
      c.roof,
      c.cabin[1][1],
      ...c.wheels,
      c.belt,
      c.cabin[0][0],
      c.cabin[1][0],
      c.cabin[2][0],
      c.cabin[3][0],
      c.body[1][0],
      c.body[2][1],
      c.body[1][1],
      c.cabin[0][1],
    ],
    n: 13,
  };
};
// Red: the slanted sign, green: its outline, blue: black type. The name of the site stands where the inserts have the name of the gum, and the three lines of figures are measured on the page.
function insert(p: Portrait, name: string, wide: number) {
  const S = 1500,
    [c, x] = sheet(),
    L = (0.5 - wide / 2 + 0.055) * S,
    W = (wide - 0.11) * S,
    items = bill(p);
  x.globalCompositeOperation = 'lighter';
  const lean = 0.2,
    top = 0.055 * S,
    high = 0.2 * S,
    put = (rim: number) => {
      x.save();
      x.transform(1, 0, -lean, 1, lean * (top + high), 0);
      const r = sign(x, face('russo'), name, [L + (W - lean * high) / 2, top, W - lean * high, high], {
        align: 'l',
        most: 0.27 * S,
        tr: -0.01,
        rim,
      });
      x.restore();
      return r;
    };
  // The outline is the same line drawn with a thick pen; moved down and to the right it becomes the thickness of the letters.
  x.fillStyle = x.strokeStyle = '#0f0';
  x.globalCompositeOperation = 'source-over';
  for (let i = 0; i < 4; i++) {
    x.save();
    x.translate(i * 3.5, i * 3.5);
    put(10);
    x.restore();
  }
  x.globalCompositeOperation = 'lighter';
  x.fillStyle = '#f00';
  const at = put(0);
  x.fillStyle = '#00f';
  const no = String((hash(p.host) % 540) + 1);
  write(x, base, no, 0.098 * S, L + 6, at.bottom + 0.078 * S, {});
  const px = items.reduce((s, i) => s + i.px, 0),
    count = items.reduce((s, i) => s + (i.t === 't' ? i.lines : i.n), 0),
    rows = [`${Math.round(px)} cm³`, `${count} HP`, `${Math.round(((p.full || 1) * p.vh) / 20)} km/h`];
  let Y = 1.142 * S;
  for (const s of [...rows].reverse()) {
    write(x, base, s, 0.058 * S, L, Y);
    Y -= 0.06 * S;
  }
  write(x, base, p.host, 0.072 * S, L, Y - 0.008 * S, { max: W });
  return c;
}

export { brushwork, car, insert, mountains, receipt, screen, view };
