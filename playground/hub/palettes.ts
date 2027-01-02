// Palettes to try on the demo collection, and how a few chosen colors make all the others.
import type { INKS, Ink } from '../../src/hub/inks';
import { blend, contrast, type Lch, rgb, toHex, toLch } from './oklch';

export const ROLES = ['background', 'controls', 'text', 'accent'] as const;
export type Side = Record<(typeof ROLES)[number], string> & { folders: string[] };
export interface Palette {
  name: string;
  /** Where its colors come from. */
  from: string;
  light: Side;
  dark: Side;
}

const side = (background: string, controls: string, text: string, accent: string, folders: string[]): Side => ({
    background,
    controls,
    text,
    accent,
    folders,
  }),
  /** The same dyes in the evening, still as far from each other. */
  dusk = (folders: string[]) =>
    folders.map(f => {
      const [l, c, h] = toLch(f);
      return toHex([0.51 + (l - 0.78) * 0.85, c, h]);
    });

interface Recipe {
  /** The hue of the ground, the controls and the words: one family, told apart by lightness. */
  hue: number;
  /** How much of it the ground has, by day and at night. */
  tint: readonly [number, number];
  /** How light the ground is by day and at night. */
  paper: number;
  night?: number;
  accent: readonly [Lch, Lch];
  folders: readonly Lch[];
}
/** A palette by the rules of docs/colors.md. */
function mixed(name: string, from: string, r: Recipe): Palette {
  const { hue, tint, paper, night = 0.24, accent } = r,
    folders = r.folders.map(toHex),
    of = (l: number, c: number) => toHex([l, c, hue]);
  return {
    name,
    from,
    light: side(
      of(paper, tint[0]),
      of(0.98, tint[0] * 0.3),
      of(0.25, Math.max(0.01, tint[1])),
      toHex(accent[0]),
      folders,
    ),
    dark: side(
      of(night, tint[1]),
      of(night + 0.07, tint[1] * 1.1),
      of(0.95, tint[0] * 0.4),
      toHex(accent[1]),
      dusk(folders),
    ),
  };
}

const album = ['#8fb3a0', '#e2bb5a', '#a9c0cf', '#dd9a86', '#c9c3a4'],
  pistachio = ['#e8b9b0', '#c3d39a', '#b08a7a', '#ecd9a0', '#b9c9c4'],
  drawer = ['#8ea8cc', '#d99a8c', '#b3c4b0', '#e8cf85', '#b5aab8'],
  gum = ['#f0a08c', '#9fb2ea', '#f5cf7a', '#c98fa8', '#b8d4c4'];

/** The first one is what the extension wears, see palette.css, hub.css and inks.ts. The next five were mixed by eye. */
export const PALETTES: readonly Palette[] = [
  mixed('Herbarium', 'Pressed leaves on a grey sheet', {
    hue: 118,
    tint: [0.014, 0.016],
    paper: 0.875,
    accent: [
      [0.49, 0.1, 138],
      [0.79, 0.12, 132],
    ],
    folders: [
      [0.68, 0.08, 135],
      [0.86, 0.08, 105],
      [0.74, 0.07, 20],
      [0.62, 0.05, 75],
      [0.82, 0.04, 220],
    ],
  }),
  {
    name: 'Apricot',
    from: 'What the extension wore before',
    light: side('#ebe5df', '#fffbf7', '#2b1a14', '#ff9e4d', ['#f7c7b5', '#bad9ed', '#bfe0c4', '#f7d994', '#d4c7f0']),
    dark: side('#2b201a', '#3d3027', '#fdf3ec', '#ff9e4d', ['#804a3b', '#385770', '#385e47', '#785c26', '#5c4a7d']),
  },
  {
    name: 'Stamp album',
    from: 'Album paper and the red of the post',
    light: side('#d9dfd8', '#f5f8f3', '#14291f', '#d23c2a', album),
    dark: side('#14231c', '#22352b', '#edf3ec', '#f0604a', dusk(album)),
  },
  {
    name: 'Pistachio',
    from: 'Chocolate with pistachio',
    light: side('#e3e0d6', '#f8f7f1', '#2e1c17', '#b5cf7a', pistachio),
    dark: side('#2a1d1a', '#3c2c28', '#f5f0e6', '#b5cf7a', dusk(pistachio)),
  },
  {
    name: 'Museum drawer',
    from: 'Grey felt and a yellow label',
    light: side('#cdd7dd', '#f2f6f8', '#15233b', '#ffc62b', drawer),
    dark: side('#162033', '#243149', '#eef3f8', '#ffc62b', dusk(drawer)),
  },
  {
    name: 'Bubble gum',
    from: 'A gum wrapper',
    light: side('#efd6d8', '#fff5f4', '#3b0f20', '#2348c7', gum),
    dark: side('#310f1d', '#48202f', '#fdeaec', '#8fb0ff', dusk(gum)),
  },
  mixed('Matchbox', 'Straw board and printer’s blue', {
    hue: 92,
    tint: [0.024, 0.018],
    paper: 0.885,
    accent: [
      [0.47, 0.15, 262],
      [0.74, 0.12, 258],
    ],
    folders: [
      [0.72, 0.13, 32],
      [0.87, 0.11, 92],
      [0.7, 0.09, 255],
      [0.8, 0.05, 150],
      [0.62, 0.06, 60],
    ],
  }),
  mixed('Blueprint', 'Drafting paper and a marking pencil', {
    hue: 238,
    tint: [0.014, 0.032],
    paper: 0.88,
    accent: [
      [0.57, 0.17, 42],
      [0.75, 0.14, 50],
    ],
    folders: [
      [0.66, 0.09, 245],
      [0.84, 0.05, 220],
      [0.75, 0.11, 48],
      [0.88, 0.08, 95],
      [0.57, 0.04, 275],
    ],
  }),
  mixed('Celadon', 'Green glaze over iron clay', {
    hue: 168,
    tint: [0.017, 0.02],
    paper: 0.875,
    accent: [
      [0.48, 0.1, 44],
      [0.76, 0.1, 58],
    ],
    folders: [
      [0.72, 0.07, 170],
      [0.89, 0.085, 135],
      [0.66, 0.09, 42],
      [0.82, 0.08, 80],
      [0.6, 0.05, 230],
    ],
  }),
  mixed('Indigo cloth', 'One dye, from one dip to ten', {
    hue: 262,
    tint: [0.01, 0.028],
    paper: 0.885,
    accent: [
      [0.42, 0.13, 266],
      [0.75, 0.1, 262],
    ],
    folders: [
      [0.58, 0.1, 264],
      [0.73, 0.08, 252],
      [0.85, 0.065, 225],
      [0.8, 0.07, 70],
      [0.66, 0.08, 20],
    ],
  }),
  mixed('Beetroot', 'Beet juice on linen', {
    hue: 350,
    tint: [0.009, 0.024],
    paper: 0.885,
    accent: [
      [0.45, 0.16, 358],
      [0.72, 0.15, 356],
    ],
    folders: [
      [0.65, 0.14, 358],
      [0.84, 0.06, 10],
      [0.76, 0.11, 125],
      [0.92, 0.07, 92],
      [0.52, 0.06, 310],
    ],
  }),
  mixed('Verdigris', 'Old copper and its green', {
    hue: 42,
    tint: [0.013, 0.018],
    paper: 0.875,
    accent: [
      [0.5, 0.085, 186],
      [0.79, 0.1, 182],
    ],
    folders: [
      [0.7, 0.08, 184],
      [0.7, 0.1, 45],
      [0.89, 0.085, 78],
      [0.84, 0.05, 200],
      [0.58, 0.06, 25],
    ],
  }),
  mixed('Peony plate', 'A botanical print', {
    hue: 112,
    tint: [0.018, 0.018],
    paper: 0.9,
    accent: [
      [0.54, 0.19, 2],
      [0.74, 0.15, 358],
    ],
    folders: [
      [0.7, 0.13, 2],
      [0.89, 0.05, 350],
      [0.62, 0.08, 145],
      [0.83, 0.1, 110],
      [0.72, 0.07, 255],
    ],
  }),
  mixed('Gouache sky', 'A painted backdrop and dark cherry', {
    hue: 226,
    tint: [0.021, 0.03],
    paper: 0.875,
    accent: [
      [0.41, 0.13, 14],
      [0.72, 0.14, 16],
    ],
    folders: [
      [0.72, 0.09, 232],
      [0.91, 0.08, 195],
      [0.6, 0.12, 15],
      [0.84, 0.09, 85],
      [0.7, 0.06, 160],
    ],
  }),
  mixed('Newsprint', 'Grey paper and process cyan', {
    hue: 95,
    tint: [0.005, 0.004],
    paper: 0.88,
    accent: [
      [0.53, 0.115, 232],
      [0.78, 0.115, 225],
    ],
    folders: [
      [0.74, 0.1, 228],
      [0.7, 0.14, 358],
      [0.89, 0.12, 100],
      [0.58, 0.01, 95],
      [0.81, 0.015, 95],
    ],
  }),
  mixed('Billiard', 'Chalk, slate and green cloth', {
    hue: 205,
    tint: [0.007, 0.012],
    paper: 0.865,
    accent: [
      [0.4, 0.09, 162],
      [0.77, 0.13, 158],
    ],
    folders: [
      [0.64, 0.1, 158],
      [0.88, 0.1, 92],
      [0.64, 0.14, 28],
      [0.74, 0.08, 250],
      [0.81, 0.045, 205],
    ],
  }),
  mixed('Plum and olive', 'Skin of a plum, an olive leaf', {
    hue: 325,
    tint: [0.01, 0.025],
    paper: 0.88,
    accent: [
      [0.5, 0.095, 115],
      [0.81, 0.13, 113],
    ],
    folders: [
      [0.6, 0.08, 325],
      [0.83, 0.065, 322],
      [0.74, 0.1, 115],
      [0.89, 0.09, 95],
      [0.67, 0.1, 35],
    ],
  }),
  mixed('Ochre and slate', 'Earth pigment on roof stone', {
    hue: 252,
    tint: [0.007, 0.016],
    paper: 0.885,
    accent: [
      [0.56, 0.115, 68],
      [0.8, 0.13, 76],
    ],
    folders: [
      [0.76, 0.12, 74],
      [0.62, 0.04, 252],
      [0.64, 0.1, 40],
      [0.84, 0.055, 235],
      [0.72, 0.05, 155],
    ],
  }),
  mixed('Lacquer box', 'Black lacquer, red inside', {
    hue: 20,
    tint: [0.006, 0.008],
    paper: 0.87,
    night: 0.2,
    accent: [
      [0.48, 0.17, 24],
      [0.68, 0.18, 26],
    ],
    folders: [
      [0.62, 0.16, 27],
      [0.82, 0.1, 82],
      [0.54, 0.02, 30],
      [0.9, 0.06, 55],
      [0.71, 0.06, 200],
    ],
  }),
  mixed('Swimming pool', 'Wet tiles and a rubber ring', {
    hue: 196,
    tint: [0.02, 0.028],
    paper: 0.895,
    accent: [
      [0.57, 0.18, 24],
      [0.75, 0.14, 28],
    ],
    folders: [
      [0.74, 0.09, 200],
      [0.9, 0.08, 170],
      [0.7, 0.14, 26],
      [0.86, 0.12, 98],
      [0.62, 0.09, 250],
    ],
  }),
];

/** Words on the accent: a very dark tone of it or white, whichever is easier to read. */
export function onAccent(accent: string): string {
  const [, c, h] = toLch(accent),
    deep = toHex([0.2, Math.min(c, 0.04), h]);
  return contrast(deep, accent) >= contrast('#ffffff', accent) ? deep : '#ffffff';
}
export const softOf = (s: Side) => blend(s.text, s.controls, 0.22);

/** All the other colors of the interface: for the style sheet and for the graphics card. */
export function wearing({ light: l, dark: d }: Palette): { css: string; inks: typeof INKS } {
  const two = (a: string, b: string) => `light-dark(${a}, ${b})`,
    clear = (hex: string, k: number) => `rgb(from ${hex} r g b / ${k})`,
    glass = blend(d.background, d.controls, 0.5),
    lift = (s: Side, k: number) => blend(s.controls, s.text, k),
    css = `
:root, #room {
  --ink: ${two(l.text, d.text)};
  --soft: ${two(softOf(l), softOf(d))};
  --face: ${two(l.controls, d.controls)};
  --solid: ${two(l.controls, blend(d.controls, d.background, 0.33))};
  --hold: ${two(blend(l.background, l.text, 0.04), lift(d, 0.08))};
  --accent: ${two(l.accent, d.accent)};
  --on-accent: ${two(onAccent(l.accent), onAccent(d.accent))};
  --shade: ${rgb(l.text)
    .map(v => Math.round(v * 255))
    .join(' ')};
}
:root { --bg: ${two(l.background, d.background)}; }
#room { --row: ${two(blend(l.controls, l.background, 0.6), lift(d, 0.04))}; }
#title {
  --soft: ${two(blend(l.text, l.controls, 0.15), blend(d.text, d.controls, 0.12))};
}
:is(.pop, .seg, #out, #dock) {
  --soft: ${two(blend(l.text, l.controls, 0.08), blend(d.text, d.controls, 0.06))};
  --hold: ${two(clear(l.text, 0.1), clear(d.text, 0.14))};
}
@media not ((prefers-reduced-transparency: reduce) or (prefers-contrast: more)) {
  :is(.pop, #out) { background: ${two(clear(l.controls, 0.68), clear(glass, 0.74))}; }
  #title { background: ${two(clear(l.controls, 0.94), clear(glass, 0.95))}; }
  :is(#line, #floor > div) { background: ${two(clear(l.controls, 0.68), clear(lift(d, 0.09), 0.66))}; }
  #room #panel {
    --row: ${two(clear(l.text, 0.07), clear(d.text, 0.07))};
    --hold: ${two(clear(l.text, 0.11), clear(d.text, 0.14))};
    --soft: ${two(blend(l.text, l.controls, 0.08), blend(d.text, d.controls, 0.06))};
    background: ${two(clear(l.controls, 0.72), clear(lift(d, 0.09), 0.66))};
  }
  #room #panel .slide .fill { background: ${two(clear(l.text, 0.13), clear(d.text, 0.17))}; }
}`;
  const shift = (hex: string, by: number): Ink => {
      const [v, c, h] = toLch(hex);
      return rgb(toHex([Math.min(0.97, Math.max(0, v + by)), c, h]));
    },
    both = <T>(make: (s: Side) => T) => [make(l), make(d)] as const;
  return {
    css,
    inks: {
      mark: both(s => rgb(s.accent)),
      pin: { edge: both(s => shift(s.accent, -0.17)), glare: both(s => shift(s.accent, 0.2)) },
      plain: [rgb(blend(l.controls, l.background, 0.2)), rgb(lift(d, 0.12))],
      dyes: both(s => s.folders.map(rgb)),
      sheet: both(s => rgb(s.controls)),
      glass: [
        [...rgb(l.controls), 0.64],
        [...rgb(glass), 0.72],
      ],
    },
  };
}
