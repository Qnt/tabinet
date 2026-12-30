// How a person writes on the back of each material: where, with what letters and in what ink.
import type { Card, Style } from '../engine/types';

const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const mix = (a: string, b: string, t: number) => {
  const to = rgb(b);
  return `#${rgb(a)
    .map((v, i) =>
      Math.round(v + (to[i] - v) * t)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
};
const light = (hex: string) => {
  const [r, g, b] = rgb(hex).map(v => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const readable = (a: string, b: string) => {
  const [x, y] = [light(a), light(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) >= 4.7;
};
/** The first of the mixes that can be read on this ground. */
const first = (ground: string, from: string, to: string, shares: number[], or: string) =>
  shares.map(t => mix(from, to, t)).find(c => readable(ground, c)) ?? or;

type Font = 'Caveat' | 'Yeseva' | 'Jost' | 'Rubik' | 'JetBrains Mono';
interface Place {
  font: Font;
  /** Size of the letters beside the usual one: the fonts are not equally large. */
  size: number;
  /** Free space above, at the sides and below, in widths of the card. */
  pad: [top: number, side: number, bottom: number];
  /** Cut into the material or printed on it: a thin edge of light or shade around the letters. */
  cut?: 'in' | 'glow';
}
const PLACES: Record<Style, Place> = {
  engraving: { font: 'Caveat', size: 1.26, pad: [0.085, 0.105, 0.095] },
  pearl: { font: 'Yeseva', size: 0.94, pad: [0.125, 0.125, 0.12] },
  tile: { font: 'Jost', size: 1, pad: [0.135, 0.14, 0.135], cut: 'in' },
  patch: { font: 'Rubik', size: 0.92, pad: [0.155, 0.16, 0.155] },
  enamel: { font: 'Jost', size: 1, pad: [0.12, 0.125, 0.115], cut: 'in' },
  foil: { font: 'Rubik', size: 0.92, pad: [0.135, 0.14, 0.135] },
  water: { font: 'Caveat', size: 1.26, pad: [0.09, 0.11, 0.1] },
  receipt: { font: 'JetBrains Mono', size: 0.8, pad: [0.1, 0.16, 0.095] },
  glass: { font: 'Rubik', size: 0.92, pad: [0.145, 0.145, 0.14] },
  screen: { font: 'JetBrains Mono', size: 0.8, pad: [0.185, 0.13, 0.27] },
  insert: { font: 'Rubik', size: 0.92, pad: [0.1, 0.16, 0.1] },
  board: { font: 'JetBrains Mono', size: 0.82, pad: [0.145, 0.145, 0.14] },
  graffiti: { font: 'Caveat', size: 1.3, pad: [0.135, 0.145, 0.135] },
  neon: { font: 'Jost', size: 1, pad: [0.165, 0.135, 0.16], cut: 'glow' },
};

/** What one writes on, as bright as it gets in the light, and the ink one would take for it. The numbers go with backs.ts. */
function ground(c: Card): [ground: string, ink: string] {
  const { paper, ink, a } = c.colors,
    dark = light(paper) < 0.18;
  switch (c.style) {
    case 'engraving':
      return dark ? [mix(paper, a, 0.12), ink] : [mix(paper, '#8d8570', 0.18), mix(ink, a, 0.2)];
    case 'pearl':
      return ['#3e4722', '#e6c78f'];
    case 'tile':
      return ['#bda084', '#3c2114'];
    case 'patch':
      return [dark ? paper : mix(paper, '#d8d8d4', 0.5), ink];
    case 'enamel':
      return [{ gold: '#d0c08e', silver: '#c8c9cc', copper: '#d0a285' }[c.metal], mix('#2a1c0c', ink, 0.25)];
    case 'foil':
      return ['#5a5a5a', '#f1f2f4'];
    case 'water':
      return ['#dfddd8', mix('#1b1d2a', a, 0.22)];
    case 'receipt':
      return ['#d6d6d5', c.print === 'blue' ? '#2b2f6c' : c.print === 'site' ? mix(a, '#000000', 0.35) : '#2c2c2e'];
    case 'glass':
      return ['#ccd2d0', mix('#17211f', ink, 0.3)];
    case 'screen':
      return ['#d8d5ca', '#2a2927'];
    case 'insert':
      return ['#dcdbd7', c.sign === 'red' ? '#a3150f' : c.sign === 'site' ? a : '#2b2a28'];
    case 'board':
      return ['#29754d', '#f1f3ee'];
    case 'graffiti':
      return dark ? [mix(paper, '#2c2d30', 0.6), '#f4f1ea'] : [mix(paper, '#b9b8b5', 0.8), '#17171b'];
    case 'neon':
      return ['#2d2a29', mix(a, '#ffffff', 0.72)];
  }
}

/** Everything the page needs to know to write on the back of this card. */
export function hand(c: Card) {
  const [on, own] = ground(c),
    end = readable(on, '#000000') ? '#000000' : '#ffffff',
    ink = first(on, own, end, [0, 0.2, 0.4, 0.6, 0.8], end);
  return {
    ...PLACES[c.style],
    ink,
    soft: first(on, ink, on, [0.24, 0.18, 0.12, 0.06], ink),
    hint: first(on, ink, on, [0.42, 0.35, 0.28, 0.22, 0.16, 0.1, 0.05], ink),
  };
}
