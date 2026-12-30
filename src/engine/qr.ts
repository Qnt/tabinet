// The code on the receipt.
import { publicAddress } from '../store/address';
import type { Portrait } from './types';

// The address of the page the card was made from. Marks that only count visitors are left out: they make the code denser and lead nowhere.
function address(p: Portrait): string {
  let u: URL;
  try {
    u = new URL(publicAddress(p.url || 'https://' + p.host + (p.path || '/')));
  } catch {
    return 'https://' + p.host;
  }
  const size = (s: string) => new TextEncoder().encode(s).length,
    most = 271;
  if (size(u.href) <= most) return u.href;
  u.search = '';
  return size(u.href) <= most ? u.href : u.origin + '/';
}
// QR code (ISO 18004), bytes only, versions 1 to 10. The smallest version that fits, then the strongest correction this version has room for.
type Level = 'L' | 'M' | 'Q';
const EC: Record<Level, [mark: number, length: number[], blocks: number[]]> = {
  L: [1, [7, 10, 15, 20, 26, 18, 20, 24, 30, 18], [1, 1, 1, 1, 1, 2, 2, 2, 2, 4]],
  M: [0, [10, 16, 26, 18, 24, 16, 18, 22, 22, 26], [1, 1, 1, 2, 2, 4, 4, 4, 5, 5]],
  Q: [3, [13, 22, 18, 26, 18, 24, 18, 22, 20, 24], [1, 1, 2, 2, 4, 4, 6, 6, 8, 8]],
};
function qr(s: string): number[][] | null {
  const data = [...new TextEncoder().encode(s)],
    total = (v: number) => {
      let n = (16 * v + 128) * v + 64;
      if (v > 1) {
        const a = Math.floor(v / 7) + 2;
        n -= (25 * a - 10) * a - 55;
        if (v > 6) n -= 36;
      }
      return n >> 3;
    },
    room = (v: number, l: Level) => total(v) - EC[l][1][v - 1] * EC[l][2][v - 1],
    need = (v: number) => Math.ceil((4 + (v > 9 ? 16 : 8) + data.length * 8) / 8);
  let v = 1;
  while (v < 10 && need(v) > room(v, 'L')) v++;
  const l = (['Q', 'M', 'L'] as const).find(l => need(v) <= room(v, l));
  if (!l) return null;
  const bits: number[] = [],
    put = (x: number, n: number) => {
      for (let i = n - 1; i >= 0; i--) bits.push((x >>> i) & 1);
    };
  put(4, 4);
  put(data.length, v > 9 ? 16 : 8);
  data.forEach(b => put(b, 8));
  const cap = room(v, l) * 8;
  put(0, Math.min(4, cap - bits.length));
  while (bits.length % 8) bits.push(0);
  for (let k = 0; bits.length < cap; k ^= 1) put(k ? 17 : 236, 8);
  const bytes: number[] = [];
  for (let i = 0; i < bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  // Reed and Solomon: the remainder of every block.
  const mul = (a: number, b: number) => {
      let z = 0;
      for (let i = 7; i >= 0; i--) {
        z = (z << 1) ^ ((z >>> 7) * 0x11d);
        z ^= ((b >>> i) & 1) * a;
      }
      return z;
    },
    deg = EC[l][1][v - 1],
    nb = EC[l][2][v - 1],
    gen: number[] = Array(deg).fill(0);
  gen[deg - 1] = 1;
  for (let i = 0, r = 1; i < deg; i++, r = mul(r, 2))
    for (let j = 0; j < deg; j++) {
      gen[j] = mul(gen[j], r);
      if (j + 1 < deg) gen[j] ^= gen[j + 1];
    }
  const all = total(v),
    short = nb - (all % nb),
    len = Math.floor(all / nb) - deg,
    blocks: [data: number[], check: number[]][] = [];
  for (let i = 0, k = 0; i < nb; i++) {
    const d = bytes.slice(k, (k += len + (i < short ? 0 : 1))),
      r: number[] = Array(deg).fill(0);
    for (const b of d) {
      const f = b ^ (r.shift() as number);
      r.push(0);
      gen.forEach((g, j) => (r[j] ^= mul(g, f)));
    }
    blocks.push([d, r]);
  }
  const flow: number[] = [];
  for (let i = 0; i <= len; i++) for (const [d] of blocks) if (i < d.length) flow.push(d[i]);
  for (let i = 0; i < deg; i++) for (const [, r] of blocks) flow.push(r[i]);
  const n = 17 + 4 * v,
    m: number[][] = Array.from({ length: n }, () => Array(n).fill(0)),
    fix: boolean[][] = Array.from({ length: n }, () => Array(n).fill(false)),
    set = (x: number, y: number, k: unknown) => {
      if (x >= 0 && y >= 0 && x < n && y < n) {
        m[y][x] = k ? 1 : 0;
        fix[y][x] = true;
      }
    };
  for (let i = 0; i < n; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }
  for (const [x, y] of [
    [3, 3],
    [n - 4, 3],
    [3, n - 4],
  ])
    for (let j = -4; j <= 4; j++)
      for (let i = -4; i <= 4; i++) {
        const d = Math.max(Math.abs(i), Math.abs(j));
        set(x + i, y + j, d !== 2 && d !== 4);
      }
  if (v > 1) {
    const k = Math.floor(v / 7) + 2,
      step = Math.ceil((v * 4 + 4) / (k * 2 - 2)) * 2,
      a = [6];
    for (let q = n - 7; a.length < k; q -= step) a.splice(1, 0, q);
    a.forEach((x, i) =>
      a.forEach((y, j) => {
        if (!((i === 0 && j === 0) || (i === 0 && j === k - 1) || (i === k - 1 && j === 0)))
          for (let q = -2; q <= 2; q++)
            for (let r = -2; r <= 2; r++) set(x + r, y + q, Math.max(Math.abs(r), Math.abs(q)) !== 1);
      }),
    );
  }
  const format = (mask: number) => {
    const d = (EC[l][0] << 3) | mask;
    let r = d;
    for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
    const b = ((d << 10) | r) ^ 0x5412,
      g = (i: number) => (b >>> i) & 1;
    for (let i = 0; i <= 5; i++) set(8, i, g(i));
    set(8, 7, g(6));
    set(8, 8, g(7));
    set(7, 8, g(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, g(i));
    for (let i = 0; i < 8; i++) set(n - 1 - i, 8, g(i));
    for (let i = 8; i < 15; i++) set(8, n - 15 + i, g(i));
    set(8, n - 8, 1);
  };
  format(0);
  if (v > 6) {
    let r = v;
    for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25);
    const b = (v << 12) | r;
    for (let i = 0; i < 18; i++) {
      const a = n - 11 + (i % 3),
        c = Math.floor(i / 3);
      set(a, c, (b >>> i) & 1);
      set(c, a, (b >>> i) & 1);
    }
  }
  let k = 0;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let q = 0; q < n; q++)
      for (let j = 0; j < 2; j++) {
        const x = right - j,
          y = (right + 1) & 2 ? q : n - 1 - q;
        if (!fix[y][x] && k < flow.length * 8) {
          m[y][x] = (flow[k >>> 3] >>> (7 - (k & 7))) & 1;
          k++;
        }
      }
  }
  const MASK: ((x: number, y: number) => number)[] = [
      (x, y) => (x + y) % 2,
      (_x, y) => y % 2,
      (x, _y) => x % 3,
      (x, y) => (x + y) % 3,
      (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2,
      (x, y) => ((x * y) % 2) + ((x * y) % 3),
      (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2,
      (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2,
    ],
    flip = (i: number) => {
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!fix[y][x] && MASK[i](x, y) === 0) m[y][x] ^= 1;
    };
  // Long runs, solid squares, false corner marks and an uneven share of black make a code harder to read; the mask with the least of them wins.
  const cost = () => {
    let q = 0,
      dark = 0;
    for (const g of [(a: number, b: number) => m[a][b], (a: number, b: number) => m[b][a]])
      for (let a = 0; a < n; a++) {
        let run = 0,
          last = -1,
          line = '';
        for (let b = 0; b < n; b++) {
          const c = g(a, b);
          line += c;
          if (c === last) {
            run++;
            if (run === 5) q += 3;
            else if (run > 5) q++;
          } else {
            last = c;
            run = 1;
          }
        }
        for (const w of ['10111010000', '00001011101'])
          for (let i = line.indexOf(w); i >= 0; i = line.indexOf(w, i + 1)) q += 40;
      }
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        dark += m[y][x];
        if (x && y && m[y][x] === m[y - 1][x] && m[y][x] === m[y][x - 1] && m[y][x] === m[y - 1][x - 1]) q += 3;
      }
    return q + Math.floor(Math.abs(dark * 20 - n * n * 10) / (n * n)) * 10;
  };
  let best = 0,
    least = 1e9;
  for (let i = 0; i < 8; i++) {
    flip(i);
    format(i);
    const q = cost();
    if (q < least) {
      least = q;
      best = i;
    }
    flip(i);
  }
  flip(best);
  format(best);
  return m;
}

export { address, qr };
