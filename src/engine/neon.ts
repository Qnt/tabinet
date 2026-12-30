// A neon sign: one word in letters of thick coloured glass with a burning tube inside. Around it a frame of thin bare tubes in a second gas.
// The alphabet is our own: every letter is a few strokes of one width, so the glass is a wide stroke and the tube a narrow one along the same line.
// Units are those of the lettering, 1500 by 1800.
import { canvas, type Pen, pen } from './canvas';
import { chroma, clamp, dist, hex, lab, masses, setC } from './core';
import { face, measure, sheet, write } from './lettering';
import type { CardOf, Colors, Portrait, Vec3 } from './types';

const S = 1500,
  /** The middle of the word. */ MID = 872;

// A gas glows in a clear colour. Every hue is at its clearest at a lightness of its own: blue is dark, yellow is pale.
function clear(c: Vec3): Vec3 {
  let best: Vec3 = [0.6, 0, 0];
  for (let l = 0.5; l < 0.86; l += 0.04) {
    const q = lab(hex(setC(c, l, 0.29)));
    if (chroma(q) > chroma(best) + 0.004) best = q;
  }
  return best;
}
/** The gas of the letters and the gas of the frame, as light. A grey page gets the red of neon itself; the second gas never looks like the first. */
export function gases(pal: Colors): number[] {
  const own = [pal.a, pal.b, pal.c].map(lab).filter(c => chroma(c) > 0.05),
    a = clear(own[0] || [0.63, 0.21, 0.12]),
    turn = Math.atan2(a[2], a[1]),
    // Warm letters stand in a cold frame and the other way round.
    b =
      own
        .slice(1)
        .map(clear)
        .find(c => dist(c, a) > 0.36) || clear([0.7, Math.cos(turn + 2.7), Math.sin(turn + 2.7)]);
  return [a, b].flatMap(c => {
    const h = hex(c);
    return [1, 3, 5].map(i => (Number.parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2);
  });
}

// ---------- the alphabet ----------
// Strokes as points across and down, both from 0 to 1. `o` after a point is a round turn, without it the turn is sharp;
// `j` is an end that joins another stroke, so its tube stops short of that one. The number is the width of the letter.
const RING = '1,.7 1,1o 0,1o 0,0o 1,0o 1,.7j',
  SOFT = '0,0 0,1 1,1o 1,.45o 0,.45j';
const LETTERS: Record<string, [string[], number?]> = {
  A: [['0,1 .36,0 .64,0 1,1', '.13,.7j .87,.7j'], 1.12],
  B: [['0,1 0,0 .94,0o .94,.47o 0,.47j', '0,1j 1,1o 1,.47o .6,.47j']],
  C: [['1,.27 1,0o 0,0o 0,1o 1,1o 1,.73']],
  D: [['0,1 0,0 1,0o 1,1o 0,1j']],
  E: [['1,0 0,0 0,1 1,1', '.88,.48 0,.48j'], 0.86],
  F: [['1,0 0,0 0,1', '.85,.48 0,.48j'], 0.84],
  G: [['1,.25 1,0o 0,0o 0,1o 1,1o 1,.52 .52,.52']],
  H: [['0,0 0,1', '1,0 1,1', '0,.48j 1,.48j']],
  I: [['0,0 0,1'], 0],
  J: [['1,0 1,1o 0,1o 0,.74'], 0.86],
  K: [['0,0 0,1', '1,0 0,.62j', '1,1 .4,.4j'], 1.04],
  L: [['0,0 0,1 1,1'], 0.82],
  M: [['0,1 0,0 .5,.62 1,0 1,1'], 1.45],
  N: [['0,1 0,0 1,1 1,0'], 1.08],
  O: [[RING]],
  P: [['0,1 0,0 1,0o 1,.54o 0,.54j']],
  Q: [[RING, '.62,.8 1.1,1.07']],
  R: [['0,1 0,0 1,0o 1,.52o 0,.52j', '.5,.52j 1,1']],
  S: [['1,.24 1,0o 0,0o 0,.48o 1,.48o 1,1o 0,1o 0,.76']],
  T: [['0,0 1,0', '.5,0j .5,1']],
  U: [['0,0 0,1o 1,1o 1,0']],
  V: [['0,0 .5,1 1,0'], 1.1],
  W: [['0,0 .25,1 .5,.25 .75,1 1,0'], 1.7],
  X: [['0,0 1,1', '1,0 .5,.5j', '0,1 .5,.5j'], 1.1],
  Y: [['0,0 .5,.54 1,0', '.5,.54j .5,1'], 1.1],
  Z: [['0,0 1,0 0,1 1,1'], 0.95],
  Б: [['.94,0 0,0 0,1 1,1o 1,.45o 0,.45j']],
  Г: [['1,0 0,0 0,1'], 0.82],
  Д: [['0,1.12 0,1 1,1 1,1.12', '.16,1j .34,0 .86,0 .86,1j'], 1.25],
  Ж: [['.5,0 .5,1', '0,0 .5,.5j', '1,0 .5,.5j', '0,1 .5,.5j', '1,1 .5,.5j'], 1.75],
  З: [['0,.22 0,0o .94,0o .94,.47o .35,.47', '.6,.47j 1,.47o 1,1o 0,1o 0,.78']],
  И: [['0,0 0,1 1,0 1,1'], 1.08],
  Й: [['0,0 0,1 1,0 1,1', '.3,-.2 .7,-.2'], 1.08],
  Л: [['0,1 .28,0 1,0 1,1'], 1.05],
  П: [['0,1 0,0 1,0 1,1']],
  У: [['0,0 .52,.62', '1,0 .4,1 .08,1'], 1.05],
  Ф: [['.5,0 .5,1', '.5,.14j 1,.14o 1,.76o .5,.76j', '.5,.14j 0,.14o 0,.76o .5,.76j'], 1.6],
  Ц: [['0,0 0,1 1,1 1,0', '1,1j 1.2,1 1.2,1.12'], 1],
  Ч: [['0,0 0,.54o 1,.54j', '1,0 1,1']],
  Ш: [['0,0 0,1 1,1 1,0', '.5,0 .5,1j'], 1.7],
  Щ: [['0,0 0,1 1,1 1,0', '.5,0 .5,1j', '1,1j 1.12,1 1.12,1.12'], 1.7],
  Ъ: [['0,0 .26,0 .26,1 1,1o 1,.45o .26,.45j'], 1.25],
  Ы: [['0,0 0,1 .62,1o .62,.45o 0,.45j', '1,0 1,1'], 1.6],
  Ь: [[SOFT]],
  Э: [['0,.27 0,0o 1,0o 1,1o 0,1o 0,.73', '1,.5j .4,.5']],
  Ю: [['0,0 0,1', '0,.5j .4,.5j', '1,.7 1,1o .4,1o .4,0o 1,0o 1,.7j'], 1.75],
  Я: [['1,1 1,0 0,0o 0,.52o 1,.52j', '.5,.52j 0,1']],
  Є: [['1,.27 1,0o 0,0o 0,1o 1,1o 1,.73', '0,.5j .6,.5']],
  1: [['0,.16 1,0 1,1'], 0.5],
  2: [['0,.24 0,0o 1,0o 1,.42 0,1 1,1']],
  4: [['.72,1 .72,0 0,.72 1.05,.72']],
  5: [['.94,0 0,0 0,.42 1,.42o 1,1o 0,1o 0,.78']],
  6: [['1,.22 1,0o 0,0o 0,1o 1,1o 1,.44o 0,.44j']],
  7: [['0,0 1,0 .35,1'], 0.95],
  8: [['.5,.47j .06,.47o .06,0o .94,0o .94,.47o .5,.47j', '.5,.47j 0,.47o 0,1o 1,1o 1,.47o .5,.47j']],
  9: [['0,.78 0,1o 1,1o 1,0o 0,0o 0,.56o 1,.56j']],
  '.': [['0,.99 0,1'], 0],
  ',': [['0,1 0,1.12'], 0],
  ':': [['0,.3 0,.31', '0,.99 0,1'], 0],
  '!': [['0,0 0,.7', '0,.99 0,1'], 0],
  '?': [['0,.24 0,0o 1,0o 1,.46o .5,.46 .5,.7', '.5,.99 .5,1']],
  "'": [['0,0 0,.14'], 0],
  '-': [['0,.5 1,.5'], 0.5],
  '+': [['0,.5 1,.5', '.5,.35 .5,.5j', '.5,.65 .5,.5j'], 0.9],
  '/': [['1,0 0,1'], 0.8],
  '#': [['.28,.1 .28,.9', '.72,.1 .72,.9', '0,.34 1,.34', '0,.66 1,.66'], 1.3],
  '&': [['1,1 .12,.24o .12,0o .78,0o .78,.3o 0,.56o 0,1o .86,1o 1,.6'], 1.1],
};
// Letters of the same shape.
const SAME = "АAВBЕEКKМMНHОOРPСCТTХXІI0O3ЗҐГ_-–-—-’'‘'\"'·.;:|I";
for (let i = 0; i < SAME.length; i += 2) LETTERS[SAME[i]] ??= LETTERS[SAME[i + 1]];

/** What of a word this alphabet can write. */
const spell = (s: string) =>
  [...s.toUpperCase()].flatMap(ch =>
    ch === ' ' || LETTERS[ch] ? [ch] : [...ch.normalize('NFD')].filter(c => LETTERS[c]),
  );

interface Point {
  x: number;
  y: number;
  round: boolean;
  join: boolean;
}
const strokes = new Map<string, Point[]>();
const points = (s: string): Point[] => {
  let p = strokes.get(s);
  if (!p) {
    p = s.split(' ').map(t => {
      const [x, y] = t.split(',');
      return { x: +x, y: Number.parseFloat(y), round: y.endsWith('o'), join: y.endsWith('j') };
    });
    strokes.set(s, p);
  }
  return p;
};
const far = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y) || 1e-6;
/** A point `d` further along the line from a to b; below zero it is before a. */
const step = (a: Point, b: Point, d: number): Point => {
  const k = d / far(a, b);
  return { ...a, x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
};
/** A stroke with its turns; sharp ones get the radius `r`, round ones as much as there is room for, up to `most`. */
function trace(d: Path2D, p: Point[], r: number, most: number) {
  const n = p.length - 1;
  d.moveTo(p[0].x, p[0].y);
  for (let i = 1; i < n; i++) {
    const room = Math.min(far(p[i - 1], p[i]) / (i > 1 ? 2 : 1), far(p[i], p[i + 1]) / (i < n - 1 ? 2 : 1));
    // The sharper the turn, the further from its corner an arc of the same radius begins.
    const [a, b, c] = [p[i - 1], p[i], p[i + 1]],
      cos = ((a.x - b.x) * (c.x - b.x) + (a.y - b.y) * (c.y - b.y)) / (far(a, b) * far(b, c)),
      reach = Math.sqrt((1 - cos) / Math.max(1e-3, 1 + cos));
    d.arcTo(
      b.x,
      b.y,
      c.x,
      c.y,
      b.round ? Math.min(most, room * reach) : Math.min(r * Math.min(1, reach), room * 0.8 * reach),
    );
  }
  d.lineTo(p[n].x, p[n].y);
}

/** The word in one to three lines, as large as the plate allows. `w` is the width of a stroke of glass. */
function compose(name: string) {
  const words = name.split(' ').filter(Boolean),
    sets: string[][] = [[words.join(' ')]];
  for (let i = 1; i < words.length; i++) {
    sets.push([words.slice(0, i).join(' '), words.slice(i).join(' ')]);
    for (let j = i + 1; j < words.length; j++)
      sets.push([words.slice(0, i).join(' '), words.slice(i, j).join(' '), words.slice(j).join(' ')]);
  }
  const GAP = 0.36;
  // In widths of a stroke. Long words are set narrower.
  const set = (s: string) => {
    const all: { strokes: Point[][]; x: number }[] = [],
      wide = clamp(1.86 - s.length * 0.03, 1.5, 1.74);
    let x = 0;
    for (const ch of s) {
      if (ch === ' ') {
        x += 1.1;
        continue;
      }
      const [lines, w = 1] = LETTERS[ch];
      all.push({ strokes: lines.map(l => points(l).map(p => ({ ...p, x: p.x * w * wide }))), x: x + 0.5 });
      x += w * wide + 1 + GAP;
    }
    return { all, w: Math.max(1, x - GAP), wide };
  };
  let best: { rows: ReturnType<typeof set>[]; w: number; high: number } | undefined;
  for (const q of sets) {
    const rows = q.map(set),
      n = rows.length,
      w = Math.min(166, 1120 / Math.max(...rows.map(r => r.w)), 1090 / (n * 5 + (n - 1) * 0.9)),
      // Small letters are drawn taller, so that a long word still fills the plate.
      high = Math.min(clamp(5.3 + (100 - w) * 0.045, 5.3, 7.6), (1090 / w - (n - 1) * 0.9) / n - 1);
    if (!best || w * Math.sqrt(high) > best.w * Math.sqrt(best.high) * 1.1) best = { rows, w, high };
  }
  return best as NonNullable<typeof best>;
}

// ---------- the frame ----------
const at = (x: number, y: number, round = false): Point => ({ x, y, round, join: false });
/** One tube of the frame, `o` inside the outer one. It is open below, where the address stands in a gap of this half width. */
function border(kind: 'deco' | 'round', o: number, gap: number): Point[] {
  const l = 92 + o,
    t = 92 + o,
    b = 1708 - o,
    s = kind === 'deco' ? 62 : 0,
    // The corner above on the left, from the side to the top; the others are its mirror images.
    corner = s
      ? [at(l, t + 2 * s), at(l + s, t + 2 * s), at(l + s, t + s), at(l + 2 * s, t + s), at(l + 2 * s, t)]
      : [at(l, t, true)],
    flip = (p: Point[], x: boolean, y: boolean) =>
      p.map(q => ({ ...q, x: x ? S - q.x : q.x, y: y ? t + b - q.y : q.y })),
    back = (p: Point[]) => [...p].reverse();
  return [
    at(S / 2 - gap, b),
    ...back(flip(corner, false, true)),
    ...corner,
    ...back(flip(corner, true, false)),
    ...flip(corner, true, true),
    at(S / 2 + gap, b),
  ];
}

export function neon(p: Portrait, card: CardOf<'neon'>, name: string) {
  const { rows, w, high } = compose(spell(name).join('').trim() || spell(p.host).join('') || 'O'),
    line = (high + 1.9) * w,
    top = MID - ((rows.length - 1) * line + (high + 1) * w) / 2 + w / 2,
    thin = clamp(w * 0.29, 11, 60) * card.tube,
    glass: { d: Path2D; low: number; high: number }[] = [],
    tubes = new Path2D(),
    coils = new Path2D();
  const coil = (d: Path2D, a: Point, b: Point, wide: number) => {
    for (let i = 0; i < 3; i++) {
      const q = step(a, b, wide * (0.05 + i * 0.36)),
        k = (wide * 0.6) / far(a, b),
        dx = (b.y - a.y) * k,
        dy = (a.x - b.x) * k;
      d.moveTo(q.x - dx, q.y - dy);
      d.lineTo(q.x + dx, q.y + dy);
    }
  };
  rows.forEach((row, r) => {
    for (const { strokes, x } of row.all) {
      const put = (q: Point): Point => ({
        ...q,
        x: S / 2 + (q.x + x - row.w / 2) * w,
        y: top + r * line + q.y * high * w,
      });
      for (const s of strokes.map(s => s.map(put))) {
        const n = s.length - 1,
          ys = s.map(q => q.y),
          // The glass runs on to the line that cuts all letters level; a slanted end is cut like the others.
          ends = (a: Point, b: Point) =>
            a.join ? a : step(a, b, Math.abs(a.x - b.x) > w * 0.2 && Math.abs(a.y - b.y) > w * 0.2 ? -w * 1.3 : -w / 2),
          body = new Path2D();
        trace(body, [ends(s[0], s[1]), ...s.slice(1, n), ends(s[n], s[n - 1])], w * 0.1, (row.wide * w) / 2);
        glass.push({ d: body, low: Math.max(...ys) + w / 2, high: Math.min(...ys) - w / 2 });
        const cut = (a: Point, b: Point) => step(a, b, Math.min(a.join ? thin * 1.25 : -w * 0.06, far(a, b) * 0.8)),
          t = [cut(s[0], s[1]), ...s.slice(1, n), cut(s[n], s[n - 1])];
        trace(tubes, t, w * 0.42, (row.wide * w) / 2);
        // The electrodes: a few turns of metal at the two ends of every tube.
        for (const [a, b] of [
          [t[0], t[1]],
          [t[n], t[n - 1]],
        ])
          if (far(a, b) > w * 0.8) coil(coils, a, b, thin);
      }
    }
  });

  // The bare tubes. Between the word and the frame there are lines of light above and below, one for every heading of the page.
  const bare = new Path2D(),
    metal = new Path2D(),
    slim = 21 * clamp(card.tube, 0.8, 1.25),
    small = measure(face('jost'), p.host, 0.1),
    size = Math.min(56, 860 / small.w),
    framed = card.frame !== 'off',
    line_ = (q: Point[], r: number) => {
      const n = q.length - 1;
      trace(bare, q, r, r);
      coil(metal, q[0], q[1], slim);
      coil(metal, q[n], q[n - 1], slim);
      // Clips that hold a long tube to the plate.
      for (let i = 0; i < n; i++) {
        const long = far(q[i], q[i + 1]),
          m = Math.floor(long / 330);
        for (let j = 0; j < m; j++) {
          const c = step(q[i], q[i + 1], ((j + 0.5) / m) * long),
            k = (slim * 0.95) / long;
          metal.moveTo(c.x - (q[i + 1].y - q[i].y) * k, c.y + (q[i + 1].x - q[i].x) * k);
          metal.lineTo(c.x + (q[i + 1].y - q[i].y) * k, c.y - (q[i + 1].x - q[i].x) * k);
        }
      }
    };
  if (card.frame !== 'off')
    for (const o of [0, 50])
      line_(border(card.frame, o, (small.w * size) / 2 + 58), card.frame === 'deco' ? 16 : 150 - o);
  const half = ((rows.length - 1) * line + (high + 1) * w) / 2,
    edge = framed ? 205 : 120,
    free = MID - half - edge - 70,
    count = clamp(masses(p).filter(m => m.t === 'h').length, 3, 5),
    lines = Math.min(count, Math.floor(free / 46));
  if (card.lines === 'on')
    for (const s of [-1, 1])
      for (let i = 0; i < lines; i++) {
        const y = MID + s * (half + 74 + i * 46),
          long = 500 * (1 - (i / (lines + 0.6)) ** 1.5);
        line_([at(S / 2 - long, y), at(S / 2 + long, y)], 1);
      }

  return {
    /** Three sheets side by side: the glass, the tube, its light within the glass; the electrodes, the light on the plate, the address in paint; the bare tubes, their light on the plate, their metal. */
    *light(): Generator<undefined, HTMLCanvasElement> {
      const [one, first] = sheet(),
        fine = first.getTransform().a,
        W = one.width,
        H = one.height,
        out = canvas(W * 3, H),
        x = pen(out);
      x.fillStyle = '#000';
      x.fillRect(0, 0, W * 3, H);
      // Every drawing is a grey sheet that goes into one channel; soft ones are drawn small.
      const layer = (part: 0 | 1 | 2, colour: string, small: number, blur: number, draw: (y: Pen) => void) => {
        const c = canvas(Math.ceil(W / small), Math.ceil(H / small)),
          y = pen(c),
          k = fine / small;
        y.fillStyle = '#000';
        y.fillRect(0, 0, c.width, c.height);
        y.setTransform(k, 0, 0, k, 0, 0);
        y.strokeStyle = y.fillStyle = '#fff';
        draw(y);
        x.save();
        x.beginPath();
        x.rect(part * W, 0, W, H);
        x.clip();
        // The light of a blurred sheet, then the colour of its channel.
        const t = canvas(c.width, c.height),
          z = pen(t);
        z.fillStyle = '#000';
        z.fillRect(0, 0, t.width, t.height);
        if (blur) z.filter = `blur(${(blur * k).toFixed(2)}px)`;
        z.drawImage(c, 0, 0);
        z.filter = 'none';
        z.globalCompositeOperation = 'multiply';
        z.fillStyle = colour;
        z.fillRect(0, 0, t.width, t.height);
        x.globalCompositeOperation = 'lighter';
        x.drawImage(t, part * W, 0, W, H);
        x.restore();
      };
      const tube = (y: Pen, wide: number, d = tubes) => {
        y.lineCap = y.lineJoin = 'round';
        y.lineWidth = wide;
        y.stroke(d);
      };
      layer(0, '#f00', 1, w * 0.075, y => {
        y.lineWidth = w;
        y.lineJoin = 'miter';
        y.miterLimit = 8;
        for (const g of glass) {
          y.save();
          y.beginPath();
          y.rect(0, g.high, S, g.low - g.high);
          y.clip();
          y.stroke(g.d);
          y.restore();
        }
      });
      yield;
      // Round across: the height of a circle.
      const round = (y: Pen, wide: number, d: Path2D) => {
        for (let i = 0; i < 9; i++) {
          const v = Math.round(255 * Math.sqrt(1 - (1 - (i + 1) / 9.5) ** 2));
          y.strokeStyle = `rgb(${v},${v},${v})`;
          tube(y, wide * (1 - i / 9), d);
        }
      };
      layer(0, '#0f0', 1, 0, y => round(y, thin, tubes));
      yield;
      layer(0, '#00f', 4, w * 0.2, y => tube(y, thin * 1.7));
      layer(1, '#f00', 1, 0, y => {
        y.lineWidth = thin * 0.2;
        y.lineCap = 'round';
        y.stroke(coils);
      });
      yield;
      layer(1, '#0c0', 8, 125, y => tube(y, w * 1.5));
      layer(1, '#030', 8, 38, y => tube(y, w));
      layer(1, '#00f', 1, 0, y => write(y, face('jost'), p.host, size, S / 2, 1700, { align: 'c', tr: 0.1 }));
      yield;
      layer(2, '#f00', 1, 0, y => round(y, slim, bare));
      layer(2, '#0b0', 8, 60, y => tube(y, slim * 2.6, bare));
      layer(2, '#040', 8, 20, y => tube(y, slim * 2, bare));
      layer(2, '#00f', 1, 0, y => {
        y.lineWidth = slim * 0.24;
        y.stroke(metal);
      });
      return out;
    },
  };
}
