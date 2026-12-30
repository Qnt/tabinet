// A portrait for a page that nobody has opened yet, only its address is known. The layout is borrowed, the colours follow from the address.
import * as Core from '../engine/core';
import type { Block, Portrait } from '../engine/types';
import { publicAddress, routeOf } from '../store/address';

const up = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** A quiet page: a bar, a headline, text and a few pictures, different for every address. */
function simple(n: number): Portrait {
  const at = (k: number) => ((n >>> (k * 3)) & 7) / 7,
    split = 0.35 + at(1) * 0.3,
    tall = 0.24 + at(2) * 0.24,
    cols = 2 + (n % 3),
    blocks: Block[] = [
      ['p', 0, 0, 1, 0.08, '#ffffff', 1],
      ['h', 0.06, 0.15, split - 0.1, 0.1, '#111111', 2],
      ['t', 0.06, 0.29, split - 0.14, 0.12, '#444444', 4],
      ['b', 0.06, 0.45, 0.12, 0.05, '#111111', 1],
      ['m', split, 0.13, 0.94 - split, tall, '#888888', 1],
    ];
  for (let i = 0; i < cols; i++) {
    const w = 0.88 / cols;
    blocks.push(['m', 0.06 + i * w, 0.6, w - 0.03, 0.22, '#999999', 1]);
    blocks.push(['t', 0.06 + i * w, 0.85, w - 0.05, 0.08, '#444444', 2]);
  }
  return {
    v: 1,
    host: '',
    name: '',
    vw: 1280,
    vh: 900,
    full: 2 + (n % 5),
    bg: '#ffffff',
    font: n & 8 ? 'sans' : 'serif',
    round: at(3) * 0.6,
    colors: [],
    blocks,
    strips: Array.from({ length: 20 }, (_, i) => [
      0.1 + ((n >>> (i % 24)) & 3) * 0.15,
      (n >>> (i % 20)) & 1 ? 0.3 : 0,
      '#ffffff',
    ]),
  };
}

/** What the page may be called: the last part of its address, or the site. */
function titleOf(u: URL, home: string): string {
  let tail = (routeOf(u.href).split('?')[0] || u.pathname).replace(/^!/, '').replace(/\/$/, '').split('/').at(-1) ?? '';
  try {
    tail = decodeURIComponent(tail);
  } catch {
    // stays as it is written
  }
  tail = tail
    .replace(/\.\w{2,5}$/, '')
    .replace(/[-_+]+/g, ' ')
    .trim();
  return tail ? up(tail) : home;
}

const homeOf = (host: string) => up(host.split('.').at(-2) ?? host);
/** The title of a card that was made without one, from its address alone. */
const guessed = (page: string) => {
  const u = new URL(publicAddress(page));
  return titleOf(u, homeOf(u.hostname.replace(/^www\./, '')));
};
/** The title of a card with a made-up look once its page was seen: the bookmark's own one stays, one guessed from the address does not. */
export const titled = (was: { page: string; title: string }, site: Portrait) =>
  was.title === guessed(was.page) ? site.title || site.name : was.title;

/** `kin`: the portrait of another page whose layout is taken. */
export function borrow(u: URL, kin?: Portrait): Portrait & { title: string } {
  const host = u.hostname.replace(/^www\./, ''),
    n = Core.hash(host + u.pathname + routeOf(u.href)),
    hue = (n % 628) / 100,
    ink = (q: number, l: number, c: number) => Core.hex([l, Math.cos(q) * c, Math.sin(q) * c]),
    title = titleOf(u, homeOf(host)),
    a = ink(hue, 0.6, 0.16),
    b = ink(hue + 2.2, 0.72, 0.12);
  return {
    ...(kin ?? simple(n)),
    host,
    path: u.pathname,
    name: title.length > 24 ? `${title.slice(0, 23).trimEnd()}…` : title,
    title,
    url: u.href,
    colors: [
      [a, 1],
      [b, 0.6],
    ],
    pix: [
      [ink(hue, n % 3 ? 0.95 : 0.22, 0.02), 0.7],
      [a, 0.2],
      [b, 0.1],
    ],
  };
}
