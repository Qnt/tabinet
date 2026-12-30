// Shared reading of a portrait: colours, main masses, density field. Seeded by the address only.
import type { Accent, Colors, Field, Kind, Mass, Palette, PaletteMode, Portrait, Vec3 } from './types';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const hash = (s: string) => {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ (c.codePointAt(0) as number), 16777619);
  return h >>> 0;
};
const rng = (a: number) => () => {
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// ---------- colour (OKLab) ----------
const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4),
  gam = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
function lab(hex: string): Vec3 {
  const [r, g, b] = [1, 3, 5].map(i => lin(parseInt(hex.slice(i, i + 2), 16) / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b),
    m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b),
    s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
function hex([L, A, B]: Vec3): string {
  for (let k = 1; ; k -= 0.06) {
    const a = A * k,
      b = B * k,
      l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3,
      m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3,
      s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    const c = [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ];
    if (k <= 0 || c.every(v => v > -0.002 && v < 1.002))
      return (
        '#' +
        c
          .map(v =>
            Math.round(clamp(gam(clamp(v, 0, 1)), 0, 1) * 255)
              .toString(16)
              .padStart(2, '0'),
          )
          .join('')
      );
  }
}
const chroma = (c: Vec3) => Math.hypot(c[1], c[2]),
  dist = (a: Vec3, b: Vec3) => Math.hypot((a[0] - b[0]) * 0.8, (a[1] - b[1]) * 2, (a[2] - b[2]) * 2);
const mix = (a: Vec3, b: Vec3, t: number) => a.map((v, i) => v + (b[i] - v) * t) as Vec3;
const setC = (c: Vec3, L: number, C: number): Vec3 => {
  const k = chroma(c) || 1;
  return [L, (c[1] / k) * C, (c[2] / k) * C];
};

type Tone = [colour: Vec3, weight: number];
function palette(p: Portrait, mode: PaletteMode = 'site'): Palette {
  const cand = [
    ...(p.pix || []).map(([h, w]): Tone => [lab(h), w]),
    ...p.colors.map(([h, w]): Tone => [lab(h), Math.min(w, 1) * 0.25]),
  ];
  const ground = p.pix?.length ? lab(p.pix.reduce((a, b) => (b[1] > a[1] ? b : a))[0]) : lab(p.bg);
  let dark = ground[0] < 0.5;
  if (mode === 'neg') dark = !dark;
  const score = ([c, w]: Tone) => (w + 0.002) ** 0.3 * chroma(c) * (c[0] > 0.25 && c[0] < 0.93 ? 1 : 0.45);
  const chosen: Vec3[] = [];
  for (const [c] of cand.filter(([c]) => chroma(c) > 0.045).sort((a, b) => score(b) - score(a)))
    if (chosen.length < 3 && chosen.every(o => dist(o, c) > 0.24)) chosen.push(c);
  const grey = !chosen.length,
    hue: Vec3 = grey ? [0.5, 0.001, 0.003] : chosen[0];
  const darkest =
    ground[0] < 0.42 ? ground : (cand.filter(([c]) => c[0] < 0.42).sort((a, b) => b[1] - a[1])[0] || [hue])[0];
  const deep: Vec3 = grey
      ? [0.2, 0.001, 0.002]
      : chroma(darkest) < 0.02
        ? setC(hue, 0.2, 0.018)
        : setC(darkest, 0.23, Math.min(0.06, chroma(darkest))),
    light: Vec3 = setC(hue, 0.955, grey ? 0.004 : 0.014);
  let paper: Vec3 = dark ? deep : light,
    ink: Vec3 = dark ? light : deep;
  let acc: Vec3[] = chosen.map(c =>
    setC(c, clamp(c[0], dark ? 0.6 : 0.5, dark ? 0.84 : 0.82), clamp(chroma(c), 0.08, 0.2)),
  );
  if (grey)
    acc = [
      [0.6, 0.001, 0.003],
      [0.76, 0.001, 0.003],
      [0.86, 0.001, 0.003],
    ];
  if (acc.length === 1) acc.push(mix(acc[0], ink, 0.5));
  if (acc.length === 2) acc.push(mix(acc[0], paper, 0.58));
  if (mode === 'one') {
    const base: Vec3 = grey ? [0.3, 0.001, 0.003] : setC(hue, dark ? 0.8 : 0.44, clamp(chroma(hue), 0.06, 0.16));
    ink = base;
    if (dark) paper = setC(hue, 0.22, 0.03);
    acc = [mix(base, paper, 0.22), mix(base, paper, 0.5), mix(base, paper, 0.74)];
  }
  return {
    dark,
    paper: hex(paper),
    ink: hex(ink),
    a: hex(acc[0]),
    b: hex(acc[1]),
    c: hex(acc[2]),
  };
}
// Neighbouring colours must differ in lightness, otherwise rays and stitches melt together.
function contrast<P extends Colors>(pal: P): P {
  const a = lab(pal.a),
    b = lab(pal.b),
    k = lab(pal.c),
    q = { ...pal };
  if (dist(b, k) < 0.19) {
    const down: Vec3 = [Math.max(0.3, Math.min(b[0], k[0] - 0.3)), b[1], b[2]],
      ch = chroma(a);
    if (ch > 0.05 && chroma(b) < ch * 0.8) {
      down[1] = a[1] * 0.7;
      down[2] = a[2] * 0.7;
    }
    q.b = hex(down);
  }
  return q;
}
const near = (h: string | null | undefined, pal: Colors): Accent => {
  if (!h) return 'a';
  const c = lab(h);
  return (['a', 'b', 'c'] as const).reduce<Accent>(
    (m, k) => (dist(lab(pal[k]), c) < dist(lab(pal[m]), c) ? k : m),
    'a',
  );
};

// ---------- layout reading ----------
// Five to nine masses that carry the page, biggest first, no near-duplicates.
const byBlocks = new WeakMap<Portrait['blocks'], Mass[]>();
function masses(p: Portrait): Mass[] {
  const cached = byBlocks.get(p.blocks);
  if (cached) return cached;
  const gain = { m: 2.4, h: 2.6, t: 1.1, b: 9, p: 0.5 },
    cap = { m: 3, h: 2, t: 4, b: 2, p: 2 },
    out: Mass[] = [],
    n: Partial<Record<Kind, number>> = {};
  const over = (a: Mass, b: Mass) =>
    Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
    Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  const pool = p.blocks
    .map(
      ([t, x, y, w, h, c, k]): Mass => ({
        t,
        x,
        y: Math.max(0, y),
        w: Math.min(w, 1 - x),
        h: Math.min(h, 1 - Math.max(0, y)),
        c,
        n: k,
      }),
    )
    .filter(m => m.h > 0.012 && m.w > 0.02);
  for (const m of pool)
    if ((m.t === 'm' || m.t === 'p') && m.w * m.h > 0.82) {
      m.skip = m.t === 'p';
      m.x = 0.2;
      m.y = 0.14;
      m.w = 0.6;
      m.h = 0.5;
    }
  const mid = (m: Mass) => [m.x + m.w / 2, m.y + m.h / 2];
  // Biggest first, but equal blocks (a grid of cards) are taken from different corners of the page.
  const value = (m: Mass) => {
    const same = out.filter(o => o.t === m.t),
      d = same.length ? Math.min(...same.map(o => Math.hypot(mid(o)[0] - mid(m)[0], mid(o)[1] - mid(m)[1]))) : 0.5;
    return m.w * m.h * gain[m.t] * (0.25 + d);
  };
  let left = pool.filter(m => !m.skip);
  while (left.length && out.length < 9) {
    const m = left.reduce((a, b) => (value(b) > value(a) ? b : a));
    left = left.filter(o => o !== m);
    if ((n[m.t] || 0) >= cap[m.t] || out.some(o => o.t === m.t && over(o, m) > 0.45 * Math.min(m.w * m.h, o.w * o.h)))
      continue;
    n[m.t] = (n[m.t] || 0) + 1;
    out.push(m);
  }
  // A page that lives in one corner is stretched to the whole picture.
  const live = out.filter(m => m.t !== 'p');
  if (live.length) {
    const a = Math.min(...live.map(m => m.y)),
      b = Math.max(...live.map(m => m.y + m.h)),
      x0 = Math.min(...live.map(m => m.x)),
      x1 = Math.max(...live.map(m => m.x + m.w)),
      ky = Math.min(1.9, 0.92 / (b - a)),
      kx = Math.min(1.5, 0.92 / (x1 - x0));
    if (ky > 1.1)
      for (const m of live) {
        m.y = (m.y - a) * ky + 0.04;
        m.h *= ky;
      }
    if (kx > 1.1)
      for (const m of live) {
        m.x = (m.x - x0) * kx + 0.04;
        m.w *= kx;
      }
  }
  byBlocks.set(p.blocks, out);
  return out;
}
// Height field of the page: pictures and headlines are hills, empty space is a plain.
function field(p: Portrait, nx: number, ny: number, soft: number): Field {
  let g = new Float64Array(nx * ny);
  const v = { m: 1, h: 0.85, b: 0.9, t: 0.42, p: 0.1 };
  for (const [t, x, y, w, h] of p.blocks) {
    const s = t === 'm' && w * h > 0.7 ? 0.35 : v[t];
    for (let j = Math.floor(y * ny); j < Math.min(ny, Math.ceil((y + h) * ny)); j++)
      for (let i = Math.floor(x * nx); i < Math.min(nx, Math.ceil((x + w) * nx)); i++)
        if (j >= 0) g[j * nx + i] = Math.max(g[j * nx + i], s) + s * 0.08;
  }
  for (let k = 0; k < soft; k++)
    for (const [dx, dy] of [
      [1, 0],
      [0, 1],
    ]) {
      const o = new Float64Array(nx * ny);
      for (let j = 0; j < ny; j++)
        for (let i = 0; i < nx; i++) {
          let s = 0;
          for (let q = -2; q <= 2; q++) s += g[clamp(j + q * dy, 0, ny - 1) * nx + clamp(i + q * dx, 0, nx - 1)];
          o[j * nx + i] = s / 5;
        }
      g = o;
    }
  let lo = Infinity,
    hi = -Infinity;
  for (const q of g) {
    lo = Math.min(lo, q);
    hi = Math.max(hi, q);
  }
  const span = hi - lo || 1;
  for (let i = 0; i < g.length; i++) g[i] = (g[i] - lo) / span;
  return {
    nx,
    ny,
    g,
    at(u: number, w: number) {
      const x = clamp(u, 0, 1) * (nx - 1),
        y = clamp(w, 0, 1) * (ny - 1),
        i = Math.min(nx - 2, x | 0),
        j = Math.min(ny - 2, y | 0),
        a = x - i,
        b = y - j;
      return (
        (g[j * nx + i] * (1 - a) + g[j * nx + i + 1] * a) * (1 - b) +
        (g[(j + 1) * nx + i] * (1 - a) + g[(j + 1) * nx + i + 1] * a) * b
      );
    },
  };
}

export { chroma, clamp, contrast, dist, field, hash, hex, lab, masses, mix, near, palette, rng, setC };
