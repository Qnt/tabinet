// The painted wall: the name as a large piece, and under it what the page left there earlier.
// Pictures and panels are patches somebody rolled over older paint, and the address is the signature. Units are those of the lettering, 1500 by 1800.
import { canvas, type Pen, pen } from './canvas';
import { clamp, hex, lab, masses, mix, near, rng } from './core';
import { glyph, outline } from './fonts';
import { face, sheet, write } from './lettering';
import type { CardOf, Face, Palette, Portrait, Vec2 } from './types';

const S = 1500;
type Wall = CardOf<'graffiti'>;

const blend = (a: string, b: string, t: number) => hex(mix(lab(a), lab(b), t));
/** What shows through where the paint is thin; close to what the shader draws. */
const bare = (card: Wall, pal: Palette) => ({ brick: '#8a4a38', paint: pal.paper, concrete: '#96938c' })[card.wall];

interface Letter {
  d: Path2D;
  /** Left, right, top and bottom of the letter, in ems. */
  box: [number, number, number, number];
}
function letter(font: Face, ch: string): Letter {
  const g = glyph(font, ch);
  return { d: outline(g, 0, 1, 4), box: g.box };
}

interface Placed {
  /** The outline where it stands. */
  d: Path2D;
  x: number;
  /** Its foot and its height. */
  low: number;
  high: number;
  /** Size of the letter in pixels. */
  k: number;
}
/** Where tags may stand, the first ones first. */
const SPOTS: Vec2[] = [
  [130, 130],
  [900, 1265],
  [960, 150],
  [150, 1290],
  [540, 175],
  [530, 1330],
  [170, 320],
  [1000, 335],
];
/** How much a letter swells, in ems, and the space to the next one. */
const SWELL = 0.062,
  GAP = 0.104;

// Every line fills the width, and the letters are pulled upwards until the piece fills its place.
function compose(name: string, rnd: () => number): Placed[] {
  const font = face('rubik'),
    w = 0.8 * S,
    h = 0.4 * S,
    words = name.toUpperCase().split(/\s+/),
    sets = [[words.join(' ')]];
  for (let i = 1; i < words.length; i++) sets.push([words.slice(0, i).join(' '), words.slice(i).join(' ')]);
  const set = (s: string) => {
    let x = 0;
    const all = [];
    for (const ch of s) {
      if (ch === ' ') {
        x += 0.24;
        continue;
      }
      const l = letter(font, ch);
      all.push({ l, x: x - l.box[0] });
      x += Math.max(0.12, l.box[1] - l.box[0]) + GAP;
    }
    return { all, w: Math.max(0.3, x) };
  };
  let best: { rows: ReturnType<typeof set>[]; k: number } | undefined;
  for (const q of sets) {
    const rows = q.map(set),
      k = Math.min(w / Math.max(...rows.map(r => r.w)), h / rows.length / 0.8);
    if (!best || k > best.k * 1.12) best = { rows, k };
  }
  const { rows } = best as NonNullable<typeof best>,
    cap = 0.72,
    // A short word next to a long one does not become a giant.
    ks = rows.map(r => Math.min(w / r.w, (h * 0.62) / cap)),
    tall = clamp(h / ks.reduce((s, k) => s + k * (cap + 0.12), 0), 1, 2.15),
    high = ks.reduce((s, k) => s + k * (cap + 0.1) * tall, 0),
    out: Placed[] = [];
  let y = -high / 2;
  rows.forEach((r, j) => {
    const k = ks[j],
      base = y + k * (cap + 0.05) * tall,
      n = r.all.length;
    y += k * (cap + 0.1) * tall;
    r.all.forEach(({ l, x }, i) => {
      const u = n > 1 ? i / (n - 1) - 0.5 : 0,
        // The ends stand taller than the middle, and no two letters stand alike.
        grow = 0.97 + 0.42 * u * u + (rnd() - 0.5) * 0.09,
        turn = (rnd() - 0.5) * 0.15 + u * 0.05,
        X = (x + (l.box[0] + l.box[1]) / 2 - r.w / 2 + GAP / 2) * k,
        Y = base - (cap / 2) * k * tall + (rnd() - 0.5) * 0.06 * k,
        m = new DOMMatrix()
          .translate(X, Y)
          .rotate((turn * 180) / Math.PI)
          .scale(k * grow ** 0.4, k * tall * grow)
          .translate(-(l.box[0] + l.box[1]) / 2, cap / 2),
        d = new Path2D();
      d.addPath(l.d, m);
      out.push({
        d,
        x: X,
        low: Y + ((cap / 2) * grow + Math.max(0, l.box[3]) * 0.8) * k * tall,
        high: cap * grow * k * tall,
        k,
      });
    });
  });
  return out;
}

// A line of a can held close: firm in the middle, soft at the rim.
function spray(x: Pen, d: Path2D, wide: number, colour: string, soft = 0.35) {
  x.strokeStyle = colour;
  x.lineCap = x.lineJoin = 'round';
  for (const [k, a] of [
    [1 + soft, 0.22],
    [1 + soft * 0.5, 0.4],
    [1, 0.95],
  ]) {
    x.globalAlpha = a;
    x.lineWidth = wide * k;
    x.stroke(d);
  }
  x.globalAlpha = 1;
}

// A patch of the roller: overlapping passes with ragged ends.
function rolled(x: Pen, rnd: () => number, [X, Y, W, H]: number[], colour: string) {
  const up = H > W * 0.8,
    long = up ? H : W,
    n = Math.max(1, Math.round((up ? W : H) / 105)),
    wide = (up ? W : H) / n;
  x.fillStyle = colour;
  for (let i = 0; i < n; i++) {
    const a = -rnd() * 34,
      b = long + rnd() * 34,
      o = i * wide - 5;
    x.globalAlpha = 0.84 + rnd() * 0.14;
    x.beginPath();
    for (let k = 0; k <= 6; k++) {
      const s = o + ((wide + 10) * k) / 6,
        e = a + rnd() * 9;
      up ? x.lineTo(X + s, Y + e) : x.lineTo(X + e, Y + s);
    }
    for (let k = 6; k >= 0; k--) {
      const s = o + ((wide + 10) * k) / 6,
        e = b + rnd() * 9;
      up ? x.lineTo(X + s, Y + e) : x.lineTo(X + e, Y + s);
    }
    x.fill();
  }
  x.globalAlpha = 1;
}

// A tag written in one go: a tall first letter, a few quick ones after it, and a stroke back under them. Only its author can read it.
function tag(x: Pen, rnd: () => number, [X, Y, W, H]: number[], colour: string) {
  const n = 3 + Math.floor(rnd() * 3),
    d = new Path2D(),
    step = W / (n + 0.6),
    to = (a: number, b: number): Vec2 => [X + a * step, Y + b * H];
  const first = Math.floor(rnd() * 4);
  if (first === 0) {
    d.moveTo(...to(0.05, 0.25));
    d.bezierCurveTo(...to(0.5, -0.35), ...to(1.1, -0.1), ...to(0.55, 0.95));
  } else if (first === 1) {
    d.moveTo(...to(0.75, 0.05));
    d.bezierCurveTo(...to(-0.3, -0.2), ...to(-0.2, 1.3), ...to(0.65, 0.85));
  } else if (first === 2) {
    d.moveTo(...to(0.7, 0));
    d.bezierCurveTo(...to(-0.2, -0.1), ...to(0, 0.45), ...to(0.4, 0.5));
    d.bezierCurveTo(...to(0.95, 0.6), ...to(0.5, 1.2), ...to(0.05, 0.9));
    d.moveTo(...to(0.55, 0.9));
  } else {
    d.moveTo(...to(0, 0.05));
    d.lineTo(...to(0.8, -0.05));
    d.lineTo(...to(0.05, 0.95));
    d.lineTo(...to(0.6, 0.9));
  }
  for (let i = 1; i <= n; i++) {
    const kind = Math.floor(rnd() * 4),
      q = i - 0.35,
      t = 0.12 + rnd() * 0.2;
    d.quadraticCurveTo(...to(q, 1.05), ...to(q + 0.1, 0.5));
    if (kind === 0) {
      d.bezierCurveTo(...to(q + 0.3, t), ...to(q + 0.75, t), ...to(q + 0.6, 0.62));
      d.bezierCurveTo(...to(q + 0.45, 1.1), ...to(q, 0.95), ...to(q + 0.15, 0.55));
      d.quadraticCurveTo(...to(q + 0.4, 0.4), ...to(q + 0.85, 0.7));
    } else if (kind === 1) {
      d.lineTo(...to(q + 0.35, t - 0.1));
      d.lineTo(...to(q + 0.3, 0.92));
      d.lineTo(...to(q + 0.85, 0.35));
    } else if (kind === 2) {
      d.bezierCurveTo(...to(q + 0.6, -0.35), ...to(q + 0.75, 0.1), ...to(q + 0.35, 0.9));
      d.quadraticCurveTo(...to(q + 0.5, 0.45), ...to(q + 0.9, 0.75));
    } else {
      d.lineTo(...to(q + 0.55, t));
      d.lineTo(...to(q + 0.2, 0.55));
      d.lineTo(...to(q + 0.75, 0.95));
    }
  }
  const [a, b] = to(n + 0.7, 0.55);
  d.bezierCurveTo(a + step * 0.5, b + H * 0.3, a - step * 0.2, b + H * 0.75, X + W * 0.3, Y + H * 1.2);
  d.lineTo(X + W * 0.12, Y + H * 1.27);
  spray(x, d, clamp(H * 0.095, 9, 14), colour);
}

function drip(x: Pen, X: number, Y: number, long: number, wide: number, colour: string) {
  x.fillStyle = colour;
  x.beginPath();
  x.moveTo(X - wide * 0.9, Y);
  x.quadraticCurveTo(X - wide * 0.42, Y + long * 0.2, X - wide * 0.4, Y + long);
  x.arc(X, Y + long, wide * 0.6, Math.PI * 0.8, Math.PI * 0.2, true);
  x.quadraticCurveTo(X + wide * 0.42, Y + long * 0.2, X + wide * 0.9, Y);
  x.fill();
}

// Letters with an outline, a fill and a block under them.
function* piece(
  x: Pen,
  card: Wall,
  name: string,
  rnd: () => number,
  pal: Palette,
  line: string,
  white: string,
): Generator<undefined, void> {
  // The piece climbs a little to the right.
  const all = compose(name, rnd),
    fine = x.getTransform().a,
    whole = new Path2D(),
    k = Math.max(...all.map(l => l.k)),
    edge = clamp(k * 0.03, 9, 20),
    deep = clamp(k * 0.12, 26, 74),
    fat = (l: Placed, more = 0) => l.k * SWELL * 2 + more;
  for (const l of all) whole.addPath(l.d);
  const widest = Math.max(...all.map(l => fat(l)));
  x.save();
  x.translate(S / 2 - deep * 0.3, 850);
  x.rotate(-0.06);
  x.lineCap = x.lineJoin = 'round';

  // A cloud of the third colour holds the piece together.
  x.save();
  x.filter = `blur(${(26 * fine).toFixed(1)}px)`;
  x.strokeStyle = pal.c;
  x.globalAlpha = 0.92;
  x.lineWidth = widest + 150;
  x.stroke(whole);
  x.restore();
  yield;

  for (let i = 0; i < card.drips; i++) {
    const l = all[Math.floor(rnd() * all.length)];
    drip(
      x,
      l.x + (rnd() - 0.5) * l.k * 0.4,
      l.low + deep * 0.4,
      90 + rnd() * 250,
      9 + rnd() * 7,
      i % 3 === 2 ? pal.a : line,
    );
  }

  // The outer line, then the block the letters stand on, then its side.
  const trail = (more: number, colour: string, from = 1, n = 14) => {
    x.strokeStyle = x.fillStyle = colour;
    for (let i = n; i >= 0; i--) {
      const t = (i / n) * from;
      x.save();
      x.translate(deep * t, deep * 0.8 * t);
      for (const l of all) {
        x.lineWidth = fat(l, more);
        x.stroke(l.d);
      }
      x.fill(whole);
      x.restore();
    }
  };
  trail(edge * 4.4, white, 1, 8);
  yield;
  trail(edge * 2, line);
  yield;
  trail(0, blend(pal.b, line, 0.3));
  yield;

  const low = Math.max(...all.map(l => l.low)),
    top = Math.min(...all.map(l => l.low - l.high)),
    fill = x.createLinearGradient(0, top, 0, low);
  fill.addColorStop(0, blend(pal.a, '#ffffff', 0.34));
  fill.addColorStop(0.42, pal.a);
  fill.addColorStop(0.62, pal.a);
  fill.addColorStop(1, blend(pal.a, pal.b, 0.82));
  for (const l of all) {
    const body = (colour: string | CanvasGradient, more: number, dx = 0, dy = 0) => {
      x.save();
      x.translate(dx, dy);
      x.strokeStyle = x.fillStyle = colour;
      x.lineWidth = Math.max(1, fat(l, more));
      x.stroke(l.d);
      x.fill(l.d);
      x.restore();
    };
    body(line, edge * 2);
    // Light falls from the upper left: a thin white rim stays there.
    const q = edge * 0.42;
    body(white, 0);
    body(fill, -q * 2, q * 0.75, q);
    yield;
  }
  // Two flares where the light catches the letters.
  for (const l of [all[0], all[all.length - 1]].slice(0, all.length > 1 ? 2 : 1)) {
    const X = l.x - l.k * 0.2,
      Y = l.low - l.k * 0.72,
      r = clamp(l.k * 0.17, 34, 78);
    x.fillStyle = white;
    x.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4,
        q = i % 2 ? r * 0.13 : r;
      x.lineTo(X + Math.cos(a) * q, Y + Math.sin(a) * q);
    }
    x.fill();
  }
  x.restore();
}

// All the paint on an empty sheet. It stops now and then, so that a frame can pass.
function* paint(
  p: Portrait,
  card: Wall,
  name: string,
  host: number,
  pal: Palette,
): Generator<undefined, HTMLCanvasElement> {
  const [c, x] = sheet(true),
    old = rng(host + 41),
    rnd = rng(host + 43),
    [dark, pale] = pal.dark ? [pal.paper, pal.ink] : [pal.ink, pal.paper],
    line = blend(dark, '#0b0b0d', 0.45),
    white = blend(pale, '#ffffff', 0.6),
    ground = bare(card, pal);

  // What was there before.
  const ms = masses(p),
    place = (m: (typeof ms)[number]) => [
      (0.08 + 0.84 * m.x) * S,
      (0.085 + 0.93 * m.y) * S,
      m.w * 0.84 * S,
      m.h * 0.93 * S,
    ];
  if (card.tags > 0) {
    ms.forEach(m => {
      if (m.t !== 'm' && m.t !== 'p') return;
      const [X, Y, W, H] = place(m);
      rolled(
        x,
        old,
        [X, Y, Math.max(170, W), Math.max(110, H)],
        blend(ground, pal[near(m.c, pal)], m.t === 'm' ? 0.5 : 0.24),
      );
    });
    yield;
    // Tags keep to the free wall above and below the piece, each to a place of its own; the last line belongs to the address.
    const pens = [line, pal.b, pal.c, white, pal.a],
      from = host % 2;
    for (let i = 0; i < card.tags; i++) {
      const [X0, Y0] = SPOTS[from ? i ^ 1 : i],
        W = 270 + old() * 150,
        H = 92 + old() * 50,
        X = clamp(X0 + (old() - 0.5) * 90, 100, S - 100 - W),
        Y = Y0 + (old() - 0.5) * 40;
      x.save();
      x.translate(X + W / 2, Y + H / 2);
      x.rotate((old() - 0.6) * 0.24);
      tag(x, old, [-W / 2, -H / 2, W, H], blend(ground, pens[(i + (host % 5)) % 5], 0.78));
      x.restore();
    }
    yield;
  }

  yield* piece(x, card, name, rnd, pal, line, white);
  yield;

  // Signed with the address.
  x.save();
  x.translate(0.9 * S, 1.075 * S);
  x.rotate(-0.05);
  x.fillStyle = x.strokeStyle = lab(ground)[0] > 0.62 ? line : white;
  write(x, face('caveat'), p.host, 128, 0, 0, { align: 'r', max: 0.74 * S, rim: 3.4 });
  x.restore();
  return c;
}

/** The paint is drawn once and read twice: how much of it there is, then its colour. */
export function graffiti(p: Portrait, card: Wall, name: string, host: number, pal: Palette) {
  let wet: HTMLCanvasElement | null = null;
  return {
    *cover(): Generator<undefined, HTMLCanvasElement> {
      wet = yield* paint(p, card, name, host, pal);
      const c = canvas(wet.width, wet.height),
        x = pen(c);
      x.drawImage(wet, 0, 0);
      x.globalCompositeOperation = 'source-in';
      x.fillStyle = '#fff';
      x.fillRect(0, 0, c.width, c.height);
      x.globalCompositeOperation = 'destination-over';
      x.fillStyle = '#000';
      x.fillRect(0, 0, c.width, c.height);
      return c;
    },
    colour() {
      const from = wet as HTMLCanvasElement,
        x = pen(from);
      wet = null;
      x.setTransform(1, 0, 0, 1, 0, 0);
      x.globalCompositeOperation = 'destination-over';
      x.fillStyle = bare(card, pal);
      x.fillRect(0, 0, from.width, from.height);
      return from;
    },
  };
}
