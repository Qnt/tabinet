// The circuit board.
import type { Pen } from './canvas';
import { clamp, rng } from './core';
import { face, shape, sheet, sign, write } from './lettering';
import type { Patch, Portrait, Vec2, Vec3, Vec4 } from './types';

// Paragraphs are chips, the main picture is the processor, headlines are connectors, buttons are lamps. The board is 1000 by 1200, parts stand on a grid of 10.
// `circuit` only finds places for the parts; the copper between their legs is laid when it is needed for the first time.
interface Pin {
  px: number;
  py: number;
  x: number;
  y: number;
  id: number;
}
interface Chip {
  x: number;
  y: number;
  w: number;
  h: number;
  n: number;
  main: boolean;
  legs: Vec4[];
}
export interface Circuit {
  S: number;
  nx: number;
  ny: number;
  busy: Uint8Array;
  pins: Pin[];
  chips: Chip[];
  lamps: Vec2[];
  small: [x: number, y: number, up: boolean, dark: boolean][];
  rows: Vec3[];
  host: number;
  /** Laid when they are needed for the first time. */
  tracks: Vec2[][] | null;
  vias: Vec2[];
}

function circuit(blocks: Patch[], host: number, parts: number): Circuit {
  const S = 10,
    nx = 100,
    ny = 120,
    rnd = rng(host),
    busy = new Uint8Array(nx * ny),
    pins: Pin[] = [],
    chips: Chip[] = [],
    lamps: Vec2[] = [],
    small: Circuit['small'] = [],
    rows: Vec3[] = [],
    snap = (v: number) => Math.round(v / S) * S,
    X = (u: number) => 90 + u * 820,
    Y = (v: number) => 85 + v * 865;
  const fill = (x: number, y: number, w: number, h: number) => {
    for (let j = Math.max(0, Math.floor(y / S)); j <= Math.min(ny - 1, Math.ceil((y + h) / S)); j++)
      for (let i = Math.max(0, Math.floor(x / S)); i <= Math.min(nx - 1, Math.ceil((x + w) / S)); i++)
        busy[j * nx + i] = 1;
  };
  const open = (x: number, y: number, w: number, h: number) => {
    for (let j = Math.floor(y / S); j <= Math.ceil((y + h) / S); j++)
      for (let i = Math.floor(x / S); i <= Math.ceil((x + w) / S); i++)
        if (i < 0 || j < 0 || i >= nx || j >= ny || busy[j * nx + i]) return false;
    return true;
  };
  // The nearest free place, looked for in growing circles.
  const place = (x: number, y: number, w: number, h: number): Vec2 | null => {
    for (let r = 0; r < 26; r++)
      for (let k = 0; k < (r ? 8 : 1); k++) {
        const a = k * 0.785 + r,
          u = snap(x + Math.cos(a) * r * 14),
          v = snap(y + Math.sin(a) * r * 14);
        if (open(u - 25, v - 25, w + 50, h + 50)) return [u, v];
      }
    return null;
  };
  // A leg: where it touches the part, and the point of the grid where its track starts.
  const pin = (px: number, py: number, gx: number, gy: number, id: number) =>
    pins.push({ px, py, x: clamp(Math.round(gx / S), 0, nx - 1), y: clamp(Math.round(gy / S), 0, ny - 1), id });
  fill(0, 0, 1000, 60);
  fill(0, 0, 60, 1200);
  fill(940, 0, 60, 1200);
  fill(0, 990, 1000, 210); // the rim and the place of the name stay free
  const chip = (x: number, y: number, w: number, h: number, n: number, main = false) => {
    const id = chips.length + 1,
      all = main || (w > 110 && h > 110),
      wide = w >= h,
      legs: Vec4[] = [];
    fill(x - 20, y - 20, w + 40, h + 40);
    const leg = (a: number, b: number, dx: number, dy: number) => {
      legs.push([a, b, dx, dy]);
      pin(a + dx * 13, b + dy * 13, a + dx * 20, b + dy * 20, id);
    };
    if (all || wide)
      for (let i = x + 20; i <= x + w - 20; i += 20) {
        leg(i, y, 0, -1);
        leg(i, y + h, 0, 1);
      }
    if (all || !wide)
      for (let j = y + 20; j <= y + h - 20; j += 20) {
        leg(x, j, -1, 0);
        leg(x + w, j, 1, 0);
      }
    chips.push({ x, y, w, h, n, main, legs });
  };
  const main = blocks.filter(b => b.t === 'm').sort((a, b) => b.w * b.h - a.w * a.h)[0] || blocks[0],
    s = snap(clamp(Math.sqrt(main.w * main.h) * 640, 230, 310));
  chip(
    snap(clamp(X(main.x + main.w / 2) - s / 2, 110, 890 - s)),
    snap(clamp(Y(main.y + main.h / 2) - s / 2, 110, 945 - s)),
    s,
    s,
    1,
    true,
  );
  const lamp = (x: number, y: number) => {
    const q = place(x, y, 30, 20);
    if (!q) return;
    const [u, v] = q,
      id = 90 + lamps.length;
    fill(u - 10, v - 10, 50, 40);
    lamps.push([u + 15, v + 10]);
    pin(u - 2, v + 10, u - 10, v + 10, id);
    pin(u + 32, v + 10, u + 40, v + 10, id);
  };
  for (const b of blocks.filter(b => b !== main && b.t !== 'x').sort((a, b) => b.w * b.h - a.w * a.h)) {
    const w = b.w * 820,
      h = b.h * 865;
    if (b.t === 'b' && lamps.length < 5) {
      lamp(X(b.x) + w / 2, Y(b.y) + h / 2);
      continue;
    }
    if (b.t === 'h') {
      const n = clamp(Math.round(w / 24), 5, 14),
        q = place(X(b.x) + 20, Y(b.y) + 10, n * 20, 30);
      if (q) {
        fill(q[0] - 10, q[1] - 10, n * 20 + 20, 50);
        rows.push([...q, n]);
        for (let i = 0; i < n; i++) pin(q[0] + i * 20 + 10, q[1] + 28, q[0] + i * 20 + 10, q[1] + 40, 70);
      }
      continue;
    }
    const most = b.w * b.h > 0.18 ? 3 : b.w * b.h > 0.07 ? 2 : 1,
      cw = clamp(w * 0.55, 80, 190),
      ch = clamp(h * 0.42, 60, 170);
    for (let i = 0; i < most; i++) {
      const k = 1 - i * 0.2,
        a = Math.max(70, snap(cw * k)),
        c = Math.max(50, snap(ch * k)),
        q = place(X(b.x) + 20 + (i % 2) * w * 0.4, Y(b.y) + 20 + i * h * 0.36, a, c);
      if (q) chip(...q, a, c, b.n);
    }
  }
  if (!lamps.length) lamp(130, 930); // a page without buttons still has power
  for (let i = 0; i < 500 && small.length < parts; i++) {
    const x = 80 + rnd() * 840,
      y = 80 + rnd() * 880,
      up = rnd() < 0.5,
      w = up ? 14 : 30,
      h = up ? 30 : 14;
    if (!open(x - 6, y - 6, w + 12, h + 12)) continue;
    const u = snap(x),
      v = snap(y),
      id = 200 + small.length;
    fill(u - 4, v - 4, w + 8, h + 8);
    small.push([u, v, up, rnd() < 0.5]);
    if (up) {
      pin(u + 7, v + 2, u + 7, v - 12, id);
      pin(u + 7, v + 28, u + 7, v + 42, id);
    } else {
      pin(u + 2, v + 7, u - 12, v + 7, id);
      pin(u + 28, v + 7, u + 42, v + 7, id);
    }
  }
  return { S, nx, ny, busy, pins, chips, lamps, small, rows, host, tracks: null, vias: [] };
}
// Shortest free way from leg to leg, turning only by 45 degrees; a leg without a partner ends in a hole to the other side of the board.
// Long work, so it stops every few milliseconds; what it finds is kept with the places, and a search given up halfway leaves nothing behind.
function* copper(m: Circuit): Generator<undefined, void> {
  if (m.tracks) return;
  let since = performance.now();
  const { S, nx, ny, pins } = m,
    busy = m.busy.slice(),
    rnd = rng(m.host + 5),
    tracks: Vec2[][] = [],
    vias: Vec2[] = [],
    D = [
      [1, 0],
      [1, 1],
      [0, 1],
      [-1, 1],
      [-1, 0],
      [-1, -1],
      [0, -1],
      [1, -1],
    ],
    starts = new Uint8Array(nx * ny),
    used = new Set<number>(),
    at = (q: Pin) => q.y * nx + q.x;
  for (const q of pins) starts[at(q)] = 1;
  const cost = new Int32Array(nx * ny),
    prev = new Int32Array(nx * ny),
    dirs = new Int8Array(nx * ny);
  const route = (a: Pin, b: Pin) => {
    const from = at(a),
      goal = at(b),
      queue: number[][] = [[from]];
    cost.fill(1e9);
    prev.fill(-1);
    dirs.fill(-1);
    cost[from] = 0;
    let found = false,
      seen = 0;
    for (let c = 0; c < queue.length && !found; c++)
      for (const q of queue[c] || []) {
        if (cost[q] !== c) continue;
        if (q === goal) {
          found = true;
          break;
        }
        if (++seen > 5000) return false;
        const x = q % nx,
          y = (q / nx) | 0;
        for (let d = 0; d < 8; d++) {
          const u = x + D[d][0],
            v = y + D[d][1],
            w = v * nx + u;
          if (
            u < 0 ||
            v < 0 ||
            u >= nx ||
            v >= ny ||
            (w !== goal && (busy[w] || starts[w])) ||
            (d % 2 && busy[y * nx + u] === 2 && busy[v * nx + x] === 2)
          )
            continue;
          const turn = dirs[q] < 0 ? 0 : Math.min((d - dirs[q] + 8) % 8, (dirs[q] - d + 8) % 8);
          if (turn > 2) continue;
          const k = c + (d % 2 ? 14 : 10) + turn * 9;
          if (k < cost[w]) {
            cost[w] = k;
            prev[w] = q;
            dirs[w] = d;
            (queue[k] || (queue[k] = [])).push(w);
          }
        }
      }
    if (!found) return false;
    const line: Vec2[] = [[b.px, b.py]];
    for (let q = goal; q >= 0; q = prev[q]) {
      busy[q] = 2;
      line.push([(q % nx) * S, ((q / nx) | 0) * S]);
    }
    line.push([a.px, a.py]);
    tracks.push(line);
    return true;
  };
  for (const i of pins.map((_, i) => i).sort((a, b) => pins[a].id - pins[b].id || a - b)) {
    if (performance.now() - since > 5) {
      yield;
      since = performance.now();
    }
    if (used.has(i)) continue;
    const a = pins[i],
      near: Vec2[] = [];
    pins.forEach((q, j) => {
      if (used.has(j) || q.id === a.id) return;
      const d = Math.hypot(q.x - a.x, q.y - a.y);
      if (d > 3) near.push([d + (q.id < 60 ? 0 : 6), j]);
    });
    near.sort((x, y) => x[0] - y[0]);
    used.add(i);
    const mate = near.slice(0, 3).find(([, j]) => route(a, pins[j]));
    if (mate) {
      used.add(mate[1]);
      continue;
    }
    const dx = a.x * S - a.px,
      dy = a.y * S - a.py,
      dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 0 : 4) : dy > 0 ? 2 : 6,
      line: Vec2[] = [
        [a.px, a.py],
        [a.x * S, a.y * S],
      ],
      len = 2 + ((rnd() * 5) | 0);
    let x = a.x,
      y = a.y;
    for (let k = 0; k < len; k++) {
      const [u, v] = D[k > len / 2 ? (dir + 1) % 8 : dir],
        w = (y + v) * nx + x + u;
      if (busy[w] || starts[w]) break;
      x += u;
      y += v;
      busy[w] = 2;
      line.push([x * S, y * S]);
    }
    tracks.push(line);
    vias.push([x * S, y * S]);
  }
  for (let i = 0; i < 260; i++) {
    const x = 7 + ((rnd() * 86) | 0),
      y = 7 + ((rnd() * 90) | 0);
    if (!busy[y * nx + x] && (x + y) % 3 === 0 && D.every(([a, b]) => busy[(y + b) * nx + x + a] !== 1)) {
      vias.push([x * S, y * S]);
      busy[y * nx + x] = 1;
    }
  }
  m.tracks = tracks;
  m.vias = vias;
}
const board = (): [HTMLCanvasElement, Pen] => {
  const [c, x] = sheet();
  x.scale(1.5, 1.5);
  return [c, x];
};
// The tracks alone: they lie under the varnish of the board.
function* tracks(m: Circuit, width: number): Generator<undefined, HTMLCanvasElement> {
  yield* copper(m);
  const [c, x] = board();
  x.strokeStyle = x.fillStyle = '#fff';
  x.lineJoin = x.lineCap = 'round';
  x.lineWidth = 5 * width;
  x.beginPath();
  for (const l of m.tracks || []) l.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b)));
  x.stroke();
  return c;
}
const plate = (x: Pen, a: number, b: number, w: number, h: number, r: number, f: string) => {
  x.fillStyle = f;
  x.beginPath();
  x.roundRect(a, b, w, h, r);
  x.fill();
};
// The name printed on the board with its address under it; both in the plain letters such boards are marked with.
const LID = 0.17,
  letter = (x: Pen, m: Circuit, name: string, f: string) => {
    const c = m.chips[0],
      q = c.w * LID,
      font = face('russo'),
      t = shape(font, [...name][0].toUpperCase()),
      k = ((c.w - 2 * q) * 0.56) / (t.top + t.low);
    x.fillStyle = f;
    write(x, font, t.s, k, c.x + c.w / 2, c.y + c.h / 2 + ((t.top - t.low) / 2) * k, {
      align: 'c',
      max: (c.w - 2 * q) * 0.74,
    });
  };
// Red: white print, green: bare metal, blue: height of the parts. The tracks come first: they decide where the holes are.
function relief(p: Portrait, m: Circuit, name: string) {
  const [c, x] = board(),
    mono = face('jetbrains-mono');
  x.globalCompositeOperation = 'lighter';
  x.fillStyle = '#f00';
  sign(x, mono, name, [500, 1012, 800, 88], { most: 118, tr: -0.01 });
  write(x, mono, p.host, 40, 500, 1152, { align: 'c', max: 800 });
  x.strokeStyle = '#f00';
  x.lineWidth = 3;
  for (const [a, b, n] of m.rows) x.strokeRect(a - 8, b - 8, n * 20 + 16, 46);
  for (const q of m.chips) {
    x.beginPath();
    x.arc(q.x - 14, q.y - 14, 4, 0, 7);
    x.fill();
  }
  for (const [a, b] of m.lamps) {
    x.beginPath();
    x.moveTo(a - 24, b - 17);
    x.lineTo(a + 24, b - 17);
    x.moveTo(a - 24, b + 17);
    x.lineTo(a + 24, b + 17);
    x.stroke();
  }
  const metal = '#0f0';
  for (const [a, b, n] of m.rows) for (let i = 0; i < n; i++) plate(x, a + i * 20 + 3, b, 14, 30, 2, metal);
  for (const [a, b] of m.vias) {
    x.fillStyle = '#0d0';
    x.beginPath();
    x.arc(a, b, 5.4, 0, 7);
    x.arc(a, b, 2.3, 0, 7, true);
    x.fill();
  }
  for (const q of m.chips)
    for (const [a, b, dx, dy] of q.legs)
      plate(
        x,
        a + (dx ? (dx > 0 ? -2 : -15) : -3.5),
        b + (dy ? (dy > 0 ? -2 : -15) : -3.5),
        dx ? 17 : 7,
        dy ? 17 : 7,
        1.2,
        metal,
      );
  for (const [a, b] of m.lamps) {
    plate(x, a - 21, b - 10, 9, 20, 1, metal);
    plate(x, a + 12, b - 10, 9, 20, 1, metal);
  }
  for (const [a, b, up] of m.small)
    for (const k of [-2, 22]) up ? plate(x, a, b + k, 14, 10, 1, metal) : plate(x, a + k, b, 10, 14, 1, metal);
  x.globalCompositeOperation = 'source-over';
  for (const [a, b] of m.lamps) plate(x, a - 13, b - 9, 26, 18, 3, 'rgb(0,0,120)');
  for (const [a, b, up] of m.small)
    up ? plate(x, a + 1, b + 6, 12, 18, 1, 'rgb(0,0,95)') : plate(x, a + 6, b + 1, 18, 12, 1, 'rgb(0,0,95)');
  for (const q of m.chips) {
    plate(x, q.x, q.y, q.w, q.h, 4, 'rgb(0,0,70)');
    plate(x, q.x + 3, q.y + 3, q.w - 6, q.h - 6, 3, 'rgb(0,0,130)');
    if (q.main) {
      const k = q.w * LID;
      plate(x, q.x + k, q.y + k, q.w - 2 * k, q.h - 2 * k, 9, 'rgb(0,255,165)');
      plate(x, q.x + k + 4, q.y + k + 4, q.w - 2 * k - 8, q.h - 2 * k - 8, 7, 'rgb(0,255,210)');
      letter(x, m, name, 'rgb(0,60,165)');
    }
  }
  return c;
}
// Colours of the parts; the varnish of the board is coloured by the shader.
function bodies(m: Circuit, name: string) {
  const [c, x] = board(),
    mono = face('jetbrains-mono'),
    mark = (name.length > 12 ? name.split(/\s+/)[0] : name).toUpperCase();
  for (const [a, b] of m.lamps) plate(x, a - 13, b - 9, 26, 18, 3, '#efeee6');
  for (const [a, b, up, dark] of m.small)
    up
      ? plate(x, a + 1, b + 6, 12, 18, 1, dark ? '#26272b' : '#b79a6c')
      : plate(x, a + 6, b + 1, 18, 12, 1, dark ? '#26272b' : '#b79a6c');
  for (const q of m.chips) {
    plate(x, q.x, q.y, q.w, q.h, 4, '#2b2d30');
    x.fillStyle = '#17181a';
    x.beginPath();
    x.arc(q.x + 14, q.y + 14, 5, 0, 7);
    x.fill();
    if (q.main) {
      letter(x, m, name, '#101113');
      continue;
    }
    const long = Math.max(q.w, q.h),
      short = Math.min(q.w, q.h),
      s = Math.min(27, short / 3.1);
    x.save();
    x.translate(q.x + q.w / 2, q.y + q.h / 2);
    if (q.h > q.w) x.rotate(-Math.PI / 2);
    x.fillStyle = '#c2c4c6';
    write(x, mono, mark, s, 0, -s * 0.08, { align: 'c', max: long - 34 });
    x.fillStyle = '#909396';
    write(x, mono, 'T-' + String(q.n || 1).padStart(2, '0'), s * 0.78, 0, s * 0.92, { align: 'c', max: long - 34 });
    x.restore();
  }
  return c;
}

export { bodies, circuit, relief, tracks };
