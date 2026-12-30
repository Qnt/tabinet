// What each material needs besides its shaders: its own edge, the numbers of its details, its pictures and the places on it.
import { canvas } from './canvas';
import { bodies, relief, tracks } from './circuit';
import { graffiti } from './graffiti';
import type { Plan } from './layout';
import { title, widthOf } from './lettering';
import { gases, neon } from './neon';
import { chart, density, print } from './pictures';
import { brushwork, insert, receipt, screen, view } from './scenes';
import type { Card, Palette, Portrait, Style, Vec2, Vec4 } from './types';

/** Edge of each material: a number for the shader. */
const OWN: Record<Style, number> = {
  board: 6,
  engraving: 7,
  water: 9,
  insert: 10,
  receipt: 8,
  glass: 0.82,
  screen: 1.14,
  pearl: 3,
  tile: 0.84,
  foil: 1,
  patch: 1,
  enamel: 1,
  graffiti: 0.79,
  neon: 0.92,
};
export const edgeOf = (card: Card) => OWN[card.style];

/** Number of a choice, in the order the shader knows. */
const nth = <T extends string>(v: T, ...names: NoInfer<T>[]) => Math.max(0, names.indexOf(v));
const TILE_NAME: Vec4 = [0.5, 1.01, 0.84, 0.105];

/** Numbers for V0 and V1 in the shaders. */
export function dials(c: Card, name: string): number[] {
  switch (c.style) {
    case 'engraving':
      return [
        nth(c.layout, 'strip', 'halves', 'centre', 'full'),
        c.density,
        c.weight,
        c.sharp,
        nth(c.lines, 'rings', 'waves', 'hatch'),
        c.inks === 'two' ? 1 : 0,
        c.cross,
        c.postmark === 'on' ? 1 : 0,
      ];
    case 'foil':
      return [c.density, c.weight, c.rainbow, c.lacquer];
    case 'patch':
      return [c.gloss];
    case 'enamel':
      return [nth(c.metal, 'gold', 'silver', 'copper'), c.cuts];
    case 'pearl':
      return [c.petals, c.dust, c.shine, c.frame === 'on' ? 1 : 0];
    case 'tile':
      return [
        nth(c.pattern, 'square', 'finger', 'hex', 'scale', 'arc'),
        c.count,
        c.gloss,
        c.crackle,
        c.grout,
        Math.min(0.47, Math.max(0.1, widthOf(name, 'jost', TILE_NAME) / 2 + 0.04)),
      ];
    case 'board':
      return [nth(c.varnish, 'site', 'green', 'black', 'blue'), nth(c.metal, 'gold', 'silver'), c.light];
    case 'insert':
      return [
        (c.turn * Math.PI) / 180,
        c.high,
        nth(c.sign, 'yellow', 'red', 'site'),
        c.folds,
        nth(c.car, 'coupe', 'sedan', 'jeep'),
        c.dots,
      ];
    case 'water':
      return [
        c.mist,
        c.wet,
        nth(c.time, 'day', 'dawn', 'night'),
        c.snow,
        nth(c.paint, 'site', 'indigo', 'sepia', 'green'),
      ];
    case 'receipt':
      return [c.crease, nth(c.print, 'black', 'blue', 'site'), c.fade, 0];
    case 'glass':
      return [
        c.count,
        Math.round(c.count * 1.2),
        c.bond === 'shift' ? 1 : 0,
        nth(c.pattern, 'cloud', 'ribs', 'diamond', 'lens'),
        c.bend,
        c.green,
        c.glow,
        c.grout,
      ];
    case 'screen':
      return [
        c.rows,
        c.glow,
        c.bulge,
        c.wear,
        nth(c.light, 'green', 'amber', 'white', 'site'),
        nth(c.body, 'bone', 'grey', 'black', 'site'),
      ];
    case 'graffiti':
      return [nth(c.wall, 'brick', 'paint', 'concrete'), c.count, c.wear];
    case 'neon':
      return [c.glow, ...gases(c.colors), nth(c.back, 'ribs', 'tiles', 'enamel')];
  }
}

/** Long drawing work stops now and then, so that a frame can pass. */
export type Drawing = HTMLCanvasElement | Generator<undefined, HTMLCanvasElement>;
type Draw = (() => Drawing) | null;

/** Cards that show a picture bring their own sources: field, grid, label. The rest share the density of the page and a name. */
export function scenery(
  p: Portrait,
  pal: Palette,
  c: Card,
  name: string,
  host: number,
  r: Plan,
): [Draw, Draw, Draw] | null {
  switch (c.style) {
    case 'water': {
      const { land } = r;
      return land ? [() => land.im, null, () => brushwork(p, c, name, host, land)] : null;
    }
    case 'receipt':
      return [null, null, () => receipt(p, c, name, pal)];
    case 'glass':
      return [
        null,
        () => view(p, pal, true),
        () => {
          const rows = Math.round(c.count * 1.2),
            h = Math.min(0.24, Math.max(1.174 / rows, name.length > 12 && name.includes(' ') ? 0.24 : 0.185));
          return title(name, 'rubik', [0.5, 1.187 - h + 0.018, 0.88, h - 0.04], { most: 0.24 }).im;
        },
      ];
    case 'board': {
      const { map } = r;
      return map ? [() => tracks(map, c.tracks), () => relief(p, map, name), () => bodies(map, name)] : null;
    }
    case 'insert':
      return [null, null, () => insert(p, name, 0.876)];
    case 'screen':
      return [
        () => title(name, 'russo', [0.335, 1.045, 0.52, 0.078], { align: 'l' }).im,
        null,
        () => screen(p, c, name),
      ];
    case 'graffiti': {
      const g = graffiti(p, c, name, host, pal);
      return [() => g.cover(), () => g.colour(), null];
    }
    case 'neon': {
      const n = neon(p, c, name);
      return [null, n.light, null];
    }
    default:
      return null;
  }
}

/** Every material writes the name in its own way: what kind of letters, how large a place, what else is said. */
export function lettering(p: Portrait, c: Card, name: string): HTMLCanvasElement {
  const same = name.toLowerCase() === p.host;
  switch (c.style) {
    case 'engraving':
      return print(name, p, c);
    case 'foil':
      return title(name, 'russo', [0.5, 0.994, 0.85, same ? 0.13 : 0.088], {
        align: 'l',
        under: same ? null : [p.host, 0.05, 1.146],
      }).im;
    case 'enamel':
      return title(name, 'jost', [0.5, 0.985, 0.8, 0.115], { tr: 0.02 }).im;
    case 'pearl':
      return title(name, 'yeseva', [0.5, 0.955, 0.74, 0.13], { tr: 0.01 }).im;
    case 'patch':
      return title(name, 'rubik', [0.5, 0.874, 0.66, 0.142], { tr: 0.015 }).im;
    default:
      return title(name, 'jost', TILE_NAME).im;
  }
}
/** The page as a height field, and the stitch chart for embroidery. */
export const ground = (p: Portrait) => density(p);
export const pattern = (p: Portrait, pal: Palette, c: Card, host: number) =>
  c.style === 'patch' ? chart(p, pal, host, c) : canvas(1, 1);

/** Places on the card that others may need. Card units, the middle is 0, 0, y points up. */
export interface Places {
  c0?: Vec2;
  /** Half width of the processor. */
  chip?: number;
  /** Middle, width and height of the picture. */
  window?: Vec4;
  /** Colour of the bare paper. */
  paper?: string;
  /** Average heights of the ridges, far to near. */
  ridges?: number[];
  /** Columns and rows of the wall; odd rows may be shifted by half a brick. */
  bricks?: Vec2;
  shifted?: boolean;
  joint?: number;
  /** Width of a narrow sheet. */
  width?: number;
}
export function places(c: Card, r: Plan): Places {
  switch (c.style) {
    case 'board':
      return { c0: r.main, chip: r.side };
    case 'water':
      return {
        window: [0, 0.1, 0.926, 0.925],
        paper: '#dedddb',
        ridges: r.land?.ridges.map(q => +q.mean.toFixed(3)),
      };
    case 'screen':
      return { window: [0, 0.062, 0.79, 0.85] };
    case 'glass':
      return { bricks: [c.count, Math.round(c.count * 1.2)], shifted: c.bond === 'shift', joint: 0.0124 };
    case 'receipt':
      return { width: 0.8 };
    case 'insert':
      return { width: 0.876, paper: '#dddcd9' };
    default:
      return {};
  }
}
