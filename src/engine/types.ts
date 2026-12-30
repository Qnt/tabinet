import type { Glyph } from './fonts';

// ---------- the page ----------
/** m picture, h headline, t text, b button, p panel. */
export type Kind = 'm' | 'h' | 't' | 'b' | 'p';
/** Kind, then x, y, width and height as shares of the window, colour, number of lines. */
export type Block = [kind: Kind, x: number, y: number, w: number, h: number, colour: string | null, lines: number];
/** What stands where on the visible part of the page: kind, x, y, width, height as shares of the window. */
export type Tile = [kind: Kind, x: number, y: number, w: number, h: number];
export type Weighted = [colour: string, weight: number];

/** What is kept of a page: rectangles, colours and names, no text except the title. */
export interface Portrait {
  v: number;
  host: string;
  /** The page the card is made from; the receipt's QR code opens it. */
  url?: string;
  path?: string;
  name: string;
  title?: string;
  vw: number;
  vh: number;
  /** Length of the page in screens. */
  full: number;
  bg: string;
  font: string;
  round: number;
  colors: Weighted[];
  blocks: Block[];
  /** The page cut from top to bottom: share of text, share of pictures, ground colour. */
  strips: [text: number, picture: number, ground: string | null][];
  /** Colours read from the screenshot. */
  pix?: Weighted[];
}

/** One of the large parts that carry the page. */
export interface Mass {
  t: Kind;
  x: number;
  y: number;
  w: number;
  h: number;
  c?: string | null;
  n: number;
  skip?: boolean;
}

/** A block on the board of 10 by 12, in shares of it; 'x' is a quiet panel that fills a gap. */
export interface Patch {
  t: Kind | 'x';
  x: number;
  y: number;
  w: number;
  h: number;
  n: number;
  c?: string | null;
}

export interface Field {
  nx: number;
  ny: number;
  g: Float64Array;
  at(u: number, w: number): number;
}

// ---------- colour ----------
export type Vec2 = [number, number];
export type Vec3 = [number, number, number];
export type Vec4 = [number, number, number, number];
export type Accent = 'a' | 'b' | 'c';
export type Colors = Record<Accent | 'paper' | 'ink', string>;
export type Palette = Colors & { dark: boolean };
export type PaletteMode = 'site' | 'neg' | 'one';

// ---------- the card ----------
/** Always the material's own. Cards stored earlier may name another one; `clean` puts it right. */
type Edge = 'own';
type Switch = 'on' | 'off';

/** What can be changed in every material. The menu reads the same list from `controls`. */
interface Details {
  engraving: {
    layout: 'strip' | 'halves' | 'centre' | 'full';
    lines: 'rings' | 'waves' | 'hatch';
    density: number;
    weight: number;
    sharp: number;
    cross: number;
    inks: 'two' | 'one';
    postmark: Switch;
  };
  pearl: { flowers: number; petals: number; dust: number; shine: number; frame: Switch };
  tile: {
    pattern: 'arc' | 'scale' | 'square' | 'hex' | 'finger';
    count: number;
    gloss: number;
    crackle: number;
    grout: number;
  };
  patch: { border: 'rhomb' | 'cross' | 'slant'; petals: number; weave: 'zigzag' | 'stripe' | 'check'; gloss: number };
  enamel: {
    metal: 'gold' | 'silver' | 'copper';
    rays: number;
    sun: number;
    bands: number;
    swell: number;
    cuts: number;
  };
  foil: { rings: number; density: number; weight: number; rainbow: number; lacquer: number };
  water: {
    ridges: number;
    sharp: number;
    snow: number;
    mist: number;
    wet: number;
    trees: number;
    time: 'day' | 'dawn' | 'night';
    paint: 'site' | 'indigo' | 'sepia' | 'green';
    caption: 'name' | 'address' | 'off';
  };
  receipt: {
    picture: Switch;
    accent: 'marker' | 'edge' | 'off';
    print: 'black' | 'blue' | 'site';
    crease: number;
    fade: number;
  };
  glass: {
    count: number;
    bond: 'grid' | 'shift';
    pattern: 'cloud' | 'ribs' | 'diamond' | 'lens';
    bend: number;
    green: number;
    glow: number;
    grout: number;
  };
  screen: {
    view: 'terrain' | 'plan' | 'table';
    light: 'green' | 'amber' | 'white' | 'site';
    relief: number;
    rows: number;
    glow: number;
    bulge: number;
    body: 'bone' | 'grey' | 'black' | 'site';
    wear: number;
  };
  insert: {
    car: 'coupe' | 'sedan' | 'jeep';
    turn: number;
    high: number;
    sign: 'yellow' | 'red' | 'site';
    folds: number;
    dots: number;
  };
  board: {
    varnish: 'site' | 'green' | 'black' | 'blue';
    metal: 'gold' | 'silver';
    tracks: number;
    parts: number;
    light: number;
  };
  graffiti: {
    wall: 'brick' | 'paint' | 'concrete';
    count: number;
    drips: number;
    tags: number;
    wear: number;
  };
  neon: {
    frame: 'deco' | 'round' | 'off';
    lines: 'on' | 'off';
    back: 'ribs' | 'tiles' | 'enamel';
    glow: number;
    tube: number;
  };
}

export type Style = keyof Details;
export type CardOf<S extends Style> = { style: S; seed: number; name: string; edge: Edge; colors: Colors } & Details[S];
/** Plain data: the same card and the same portrait always give the same picture. */
export type Card = { [S in Style]: CardOf<S> }[Style];

export type Value = string | number;
/** Wishes that a random card must keep: 'count', 'colors.a', and so on. */
export type Keep = Record<string, Value | Partial<Colors> | undefined>;

// ---------- the list of controls ----------
export interface ChoiceControl {
  key: string;
  label: string;
  type: 'choice';
  options: readonly (readonly [value: string, label: string])[];
}
export interface RangeControl {
  key: string;
  label: string;
  type: 'range';
  min: number;
  max: number;
  step: number;
}
export interface ColorControl {
  key: string;
  label: string;
  type: 'color';
}
export interface TextControl {
  key: string;
  label: string;
  type: 'text';
  max: number;
}
export type Control = ChoiceControl | RangeControl | ColorControl | TextControl;

/** Latin, Cyrillic and what to fall back on, in the order they are asked for a letter. */
export type Face = ((code: number) => Glyph | undefined)[];
