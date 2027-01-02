// A card is plain data: material, seed, colours and the details of that material. The same data always draws the same card.
import { pageKey } from '../store/address';
import { contrast, hash, lab, palette, rng } from './core';
import type {
  Card,
  CardOf,
  ChoiceControl,
  ColorControl,
  Colors,
  Control,
  Keep,
  PaletteMode,
  Portrait,
  RangeControl,
  Style,
  TextControl,
  Value,
} from './types';

/** Material, its name, a fitting table colour and the tone of its lettering. */
const STYLES: readonly (readonly [style: Style, label: string, table: string, tone: 'light' | 'dark'])[] = [
  ['engraving', 'Engraving', '#2c4a5e', 'light'],
  ['pearl', 'Mother-of-pearl', '#8f1d22', 'light'],
  ['tile', 'Ceramic', '#d9d4c8', 'dark'],
  ['patch', 'Embroidery', '#b9b4a9', 'dark'],
  ['enamel', 'Enamel', '#23262c', 'light'],
  ['foil', 'Hologram', '#0b0b0d', 'light'],
  ['water', 'Watercolor', '#6f8a94', 'light'],
  ['receipt', 'Receipt', '#3a4f8a', 'light'],
  ['glass', 'Glass blocks', '#d8dcd9', 'dark'],
  ['screen', 'Retro computer', '#15181a', 'light'],
  ['insert', 'Gum insert', '#a8483a', 'light'],
  ['board', 'Circuit board', '#e4e6e2', 'dark'],
  ['graffiti', 'Graffiti', '#4b5157', 'light'],
  ['neon', 'Neon sign', '#15131c', 'light'],
];
type Choice = ChoiceControl & { def: string; roll?: string[] };
type Range = RangeControl & { def: number; roll: [number, number] };
const choice = (
  key: string,
  label: string,
  options: ChoiceControl['options'],
  def = options[0][0],
  roll?: string[],
): Choice => ({ key, label, type: 'choice', options, def, roll });
// roll: the part of the range a random card may use, narrower than what a person may set.
const range = (
  key: string,
  label: string,
  min: number,
  max: number,
  step: number,
  def: number,
  roll: [number, number] = [min, max],
): Range => ({
  key,
  label,
  type: 'range',
  min,
  max,
  step,
  def,
  roll,
});
const DETAILS: Record<Style, (Choice | Range)[]> = {
  engraving: [
    choice('layout', 'Layout', [
      ['strip', 'Name below'],
      ['halves', 'Name above'],
      ['centre', 'Centered'],
      ['full', 'Full size'],
    ]),
    choice('lines', 'Line pattern', [
      ['rings', 'Circles'],
      ['waves', 'Waves'],
      ['hatch', 'Hatching'],
    ]),
    range('density', 'Line density', 36, 100, 2, 62, [48, 84]),
    range('weight', 'Line weight', 0.5, 1.5, 0.05, 1, [0.8, 1.25]),
    range('sharp', 'Block contrast', 0, 1, 0.05, 0.75, [0.2, 1]),
    range('cross', 'Cross-hatching', 0, 1, 0.1, 0.6, [0, 1]),
    choice('inks', 'Inks', [
      ['two', 'Two'],
      ['one', 'One'],
    ]),
    choice(
      'postmark',
      'Postmark',
      [
        ['off', 'Off'],
        ['on', 'On'],
      ],
      'off',
      ['off', 'off', 'on'],
    ),
  ],
  pearl: [
    range('flowers', 'Flowers', 1, 9, 1, 7, [3, 9]),
    range('petals', 'Petals', 6, 16, 1, 12, [8, 14]),
    range('dust', 'Gold dust', 0, 2, 0.1, 1, [0.3, 1.8]),
    range('shine', 'Iridescence', 0, 1.4, 0.1, 0.6, [0.4, 1.1]),
    choice(
      'frame',
      'Frame',
      [
        ['on', 'On'],
        ['off', 'Off'],
      ],
      'on',
      ['on', 'on', 'off'],
    ),
  ],
  tile: [
    choice('pattern', 'Tiles', [
      ['arc', 'Arcs'],
      ['scale', 'Scales'],
      ['square', 'Squares'],
      ['hex', 'Hexagons'],
      ['finger', 'Sticks'],
    ]),
    range('count', 'Tiles per row', 5, 18, 1, 9, [7, 14]),
    range('gloss', 'Gloss', 0, 1, 0.05, 0.85, [0.15, 1]),
    range('crackle', 'Crackle', 0, 1, 0.05, 0.35, [0, 0.9]),
    range('grout', 'Dark grout', 0, 1, 0.05, 0.15, [0, 1]),
  ],
  patch: [
    choice(
      'border',
      'Border',
      [
        ['rhomb', 'Diamonds'],
        ['cross', 'Crosses'],
        ['slant', 'Slanted'],
      ],
      'rhomb',
    ),
    range('petals', 'Petals', 4, 12, 2, 8),
    choice('weave', 'Text pattern', [
      ['zigzag', 'Zigzag'],
      ['stripe', 'Stripes'],
      ['check', 'Checks'],
    ]),
    range('gloss', 'Thread shine', 0, 2.5, 0.1, 1, [0.5, 2]),
  ],
  enamel: [
    choice('metal', 'Metal', [
      ['gold', 'Gold'],
      ['silver', 'Silver'],
      ['copper', 'Copper'],
    ]),
    range('rays', 'Rays', 8, 40, 2, 22, [12, 36]),
    range('sun', 'Sun', 0.06, 0.2, 0.005, 0.13, [0.09, 0.175]),
    range('bands', 'Waves', 2, 7, 1, 5, [3, 7]),
    range('swell', 'Wave height', 0, 0.04, 0.002, 0.012, [0.004, 0.03]),
    range('cuts', 'Carving', 0, 2, 0.1, 1, [0.5, 1.6]),
  ],
  foil: [
    range('rings', 'Rings', 1, 7, 1, 3, [2, 6]),
    range('density', 'Line density', 24, 110, 2, 66, [40, 96]),
    range('weight', 'Line weight', 0.4, 1.6, 0.05, 1, [0.7, 1.35]),
    range('rainbow', 'Rainbow', 0, 1.6, 0.1, 1, [0.6, 1.4]),
    range('lacquer', 'Lacquer', 0, 1, 0.05, 0.9, [0.5, 1]),
  ],
  water: [
    range('ridges', 'Ridges', 3, 5, 1, 4, [3, 5]),
    range('sharp', 'Sharp peaks', 0, 1, 0.05, 0.7, [0.35, 1]),
    range('snow', 'Snow', 0, 1, 0.05, 0.55, [0.1, 0.9]),
    range('mist', 'Mist', 0, 1, 0.05, 0.5, [0.2, 0.9]),
    range('wet', 'Washes', 0, 1.5, 0.05, 0.8, [0.4, 1.3]),
    range('trees', 'Fir trees', 0, 24, 1, 9, [0, 18]),
    choice('time', 'Time', [
      ['day', 'Day'],
      ['dawn', 'Dawn'],
      ['night', 'Night'],
    ]),
    choice(
      'paint',
      'Paint',
      [
        ['site', 'Site colors'],
        ['indigo', 'Indigo'],
        ['sepia', 'Sepia'],
        ['green', 'Green'],
      ],
      'site',
      ['site', 'site', 'site', 'indigo', 'sepia', 'green'],
    ),
    choice(
      'caption',
      'Caption',
      [
        ['name', 'Name'],
        ['address', 'Name, address'],
        ['off', 'Off'],
      ],
      'name',
      ['name', 'name', 'address'],
    ),
  ],
  receipt: [
    choice(
      'picture',
      'Picture on top',
      [
        ['on', 'On'],
        ['off', 'Off'],
      ],
      'on',
      ['on', 'on', 'off'],
    ),
    choice(
      'accent',
      'Color accent',
      [
        ['marker', 'Marker'],
        ['edge', 'Roll edges'],
        ['off', 'Off'],
      ],
      'marker',
      ['marker', 'marker', 'edge'],
    ),
    choice(
      'print',
      'Print',
      [
        ['black', 'Black'],
        ['blue', 'Blue'],
        ['site', 'Site color'],
      ],
      'black',
      ['black', 'black', 'blue', 'site'],
    ),
    range('crease', 'Creases', 0, 1, 0.05, 0.25, [0.05, 0.7]),
    range('fade', 'Fading', 0, 1, 0.05, 0.15, [0, 0.35]),
  ],
  glass: [
    range('count', 'Blocks per row', 3, 8, 1, 5, [4, 7]),
    choice(
      'bond',
      'Layout',
      [
        ['grid', 'Straight'],
        ['shift', 'Staggered'],
      ],
      'grid',
      ['grid', 'grid', 'shift'],
    ),
    choice('pattern', 'Glass pattern', [
      ['cloud', 'Waves'],
      ['ribs', 'Ribs'],
      ['diamond', 'Diamonds'],
      ['lens', 'Lens'],
    ]),
    range('bend', 'Pattern depth', 0, 2, 0.1, 1, [0.6, 1.6]),
    range('green', 'Green tint', 0, 1, 0.05, 0.45, [0.1, 0.9]),
    range('glow', 'Backlight', 0.5, 1.8, 0.1, 1.2, [0.9, 1.6]),
    range('grout', 'Dark grout', 0, 1, 0.05, 0.1, [0, 1]),
  ],
  screen: [
    choice('view', 'On screen', [
      ['terrain', 'Terrain'],
      ['plan', 'Plan'],
      ['table', 'Table'],
    ]),
    choice(
      'light',
      'Phosphor',
      [
        ['green', 'Green'],
        ['amber', 'Amber'],
        ['white', 'White'],
        ['site', 'Site color'],
      ],
      'green',
      ['green', 'green', 'amber', 'white', 'site'],
    ),
    range('relief', 'Terrain height', 0.3, 2, 0.1, 1, [0.6, 1.6]),
    range('rows', 'Scan lines', 0, 1, 0.05, 0.6, [0.3, 0.9]),
    range('glow', 'Glow', 0, 2, 0.1, 1, [0.6, 1.5]),
    range('bulge', 'Screen bulge', 0, 1.5, 0.1, 0.8, [0.4, 1.2]),
    choice(
      'body',
      'Case',
      [
        ['bone', 'Bone'],
        ['grey', 'Gray'],
        ['black', 'Black'],
        ['site', 'Site color'],
      ],
      'bone',
      ['bone', 'bone', 'grey', 'black', 'site'],
    ),
    range('wear', 'Wear', 0, 1, 0.05, 0.4, [0.1, 0.8]),
  ],
  insert: [
    choice('car', 'Car', [
      ['coupe', 'Coupe'],
      ['sedan', 'Sedan'],
      ['jeep', 'SUV'],
    ]),
    range('turn', 'Turn', -60, 60, 2, 34, [-48, 48]),
    range('high', 'Camera height', 0, 1, 0.05, 0.45, [0.2, 0.8]),
    choice(
      'sign',
      'Title color',
      [
        ['yellow', 'Yellow'],
        ['red', 'Red'],
        ['site', 'Site color'],
      ],
      'yellow',
      ['yellow', 'yellow', 'red', 'site'],
    ),
    range('folds', 'Folds', 0, 1, 0.05, 0.45, [0.15, 0.9]),
    range('dots', 'Print dots', 0, 1, 0.05, 0.5, [0.2, 0.9]),
  ],
  board: [
    choice(
      'varnish',
      'Board color',
      [
        ['site', 'Site color'],
        ['green', 'Green'],
        ['black', 'Black'],
        ['blue', 'Blue'],
      ],
      'site',
      ['site', 'site', 'site', 'green', 'black'],
    ),
    choice('metal', 'Metal', [
      ['gold', 'Gold'],
      ['silver', 'Silver'],
    ]),
    range('tracks', 'Track width', 0.6, 1.6, 0.1, 1, [0.8, 1.3]),
    range('parts', 'Small parts', 0, 80, 2, 34, [16, 60]),
    range('light', 'Lamp light', 0, 2, 0.1, 1, [0.6, 1.6]),
  ],
  graffiti: [
    choice('wall', 'Wall', [
      ['brick', 'Bare brick'],
      ['paint', 'Painted brick'],
      ['concrete', 'Concrete'],
    ]),
    range('count', 'Bricks per row', 3, 8, 1, 5, [4, 7]),
    range('drips', 'Drips', 0, 16, 1, 7, [2, 13]),
    range('tags', 'Old paint', 0, 8, 1, 4, [1, 7]),
    range('wear', 'Wear', 0, 1, 0.05, 0.25, [0.05, 0.5]),
  ],
  neon: [
    choice('frame', 'Frame', [
      ['deco', 'Stepped'],
      ['round', 'Round'],
      ['off', 'None'],
    ]),
    choice('lines', 'Lines', [
      ['on', 'On'],
      ['off', 'Off'],
    ]),
    choice('back', 'Backing', [
      ['ribs', 'Ribbed metal'],
      ['tiles', 'Glazed tiles'],
      ['enamel', 'Old enamel'],
    ]),
    range('glow', 'Glow', 0.4, 1.6, 0.05, 1, [0.8, 1.3]),
    range('tube', 'Tube width', 0.7, 1.4, 0.05, 1, [0.85, 1.25]),
  ],
};
// Hand-composed looks for an automatic card. The first one of each material is the plain default.
type Own<S extends Style> = Partial<Omit<CardOf<S>, 'style' | 'seed' | 'name' | 'edge' | 'colors'>>;
/** One composed look. `likes` gives it more weight on a page with such letters, or with round or square corners. */
interface Variant<S extends Style> {
  details: Own<S>;
  likes?: Partial<Record<'serif' | 'sans' | 'mono' | 'round' | 'square', number>>;
}
const VARIANTS: { [S in Style]: Variant<S>[] } = {
  engraving: [
    { details: {} },
    {
      details: {
        layout: 'halves',
        lines: 'hatch',
        density: 52,
        weight: 1.05,
        sharp: 0.9,
        cross: 0.8,
        inks: 'two',
        postmark: 'off',
      },
    },
    {
      details: { layout: 'centre', lines: 'waves', density: 78, weight: 1, sharp: 0.75, cross: 0.4, inks: 'one' },
      likes: { serif: 1.5 },
    },
    {
      details: { layout: 'full', lines: 'rings', density: 60, weight: 1, sharp: 0.7, cross: 1, inks: 'two' },
      likes: { square: 0.8 },
    },
    {
      details: {
        layout: 'strip',
        lines: 'hatch',
        density: 56,
        weight: 1,
        sharp: 0.85,
        cross: 0.6,
        inks: 'two',
        postmark: 'on',
      },
    },
  ],
  pearl: [
    { details: {} },
    { details: { flowers: 3, petals: 8, dust: 0.6, shine: 0.7, frame: 'off' }, likes: { square: 0.8 } },
    { details: { flowers: 9, petals: 14, dust: 0.4, shine: 0.6, frame: 'off' }, likes: { round: 1 } },
  ],
  tile: [
    { details: {} },
    { details: { pattern: 'scale', count: 8, gloss: 0.9, crackle: 0.2, grout: 0.1 }, likes: { round: 1.5 } },
    { details: { pattern: 'square', count: 10, gloss: 0.75, crackle: 0.5, grout: 0.3 }, likes: { square: 1.5 } },
    { details: { pattern: 'hex', count: 8, gloss: 0.8, crackle: 0.4, grout: 0.25 }, likes: { square: 1.5 } },
    { details: { pattern: 'finger', count: 10, gloss: 0.95, crackle: 0.15, grout: 0.05 }, likes: { round: 0.8 } },
  ],
  patch: [
    { details: {} },
    { details: { border: 'cross', weave: 'check', petals: 6, gloss: 1.2 }, likes: { square: 1 } },
    { details: { border: 'slant', weave: 'stripe', petals: 10, gloss: 0.8 }, likes: { square: 0.8 } },
    { details: { border: 'rhomb', weave: 'stripe', petals: 4, gloss: 1.6 }, likes: { round: 1 } },
  ],
  enamel: [
    { details: {} },
    { details: { metal: 'silver', rays: 32, sun: 0.1, bands: 6, swell: 0.01, cuts: 0.8 }, likes: { square: 1 } },
    { details: { metal: 'copper', rays: 14, sun: 0.17, bands: 3, swell: 0.024, cuts: 0.8 }, likes: { round: 1 } },
    { details: { metal: 'gold', rays: 36, sun: 0.175, bands: 3, swell: 0.006, cuts: 0.6 }, likes: { serif: 1 } },
  ],
  foil: [
    { details: {} },
    { details: { rings: 2, density: 40, weight: 0.7, rainbow: 1.1, lacquer: 1 }, likes: { serif: 1 } },
    { details: { rings: 6, density: 48, weight: 0.8, rainbow: 0.7, lacquer: 1 }, likes: { round: 0.8 } },
  ],
  water: [
    { details: {}, likes: { sans: 1.7, serif: 1.7, mono: 1.7 } },
    {
      details: {
        ridges: 3,
        sharp: 0.9,
        snow: 0.85,
        mist: 0.35,
        wet: 0.6,
        trees: 4,
        time: 'dawn',
        paint: 'indigo',
        caption: 'name',
      },
      likes: { round: 1 },
    },
    {
      details: {
        ridges: 5,
        sharp: 0.4,
        snow: 0.25,
        mist: 0.85,
        wet: 1.2,
        trees: 16,
        time: 'day',
        caption: 'name',
        paint: 'green',
      },
      likes: { mono: 0.8 },
    },
    {
      details: {
        ridges: 4,
        sharp: 0.75,
        snow: 0.8,
        mist: 0.45,
        wet: 0.9,
        trees: 12,
        time: 'day',
        caption: 'name',
        paint: 'sepia',
      },
      likes: { serif: 1.5 },
    },
  ],
  receipt: [
    { details: {} },
    { details: { picture: 'off', accent: 'edge', print: 'blue', crease: 0.15, fade: 0.05 }, likes: { serif: 1 } },
    { details: { picture: 'on', accent: 'edge', print: 'site', crease: 0.4, fade: 0 }, likes: { round: 1 } },
    { details: { picture: 'off', accent: 'marker', print: 'black', crease: 0.5, fade: 0.1 }, likes: { square: 0.8 } },
  ],
  glass: [
    { details: {} },
    {
      details: { count: 4, bond: 'shift', pattern: 'ribs', bend: 1.3, green: 0.3, glow: 1.4, grout: 0.25 },
      likes: { round: 0.8 },
    },
    {
      details: { count: 5, bond: 'grid', pattern: 'diamond', bend: 0.6, green: 0.6, glow: 1.4, grout: 0.7 },
      likes: { square: 1.5 },
    },
    {
      details: { count: 7, bond: 'shift', pattern: 'lens', bend: 1.4, green: 0.2, glow: 1.5, grout: 0 },
      likes: { round: 2 },
    },
  ],
  screen: [
    { details: {} },
    {
      details: { view: 'plan', light: 'amber', relief: 0.8, rows: 0.7, glow: 1.2, bulge: 0.6, body: 'grey', wear: 0.5 },
      likes: { square: 1 },
    },
    {
      details: { view: 'table', light: 'site', relief: 1.2, rows: 0.5, glow: 0.9, bulge: 0.9, body: 'bone', wear: 0.3 },
      likes: { mono: 2 },
    },
    {
      details: {
        view: 'terrain',
        light: 'white',
        relief: 1.5,
        rows: 0.4,
        glow: 1.4,
        bulge: 1,
        body: 'black',
        wear: 0.2,
      },
      likes: { round: 0.8 },
    },
  ],
  insert: [
    { details: {} },
    { details: { turn: -38, high: 0.75, sign: 'red', folds: 0.7, dots: 0.7 }, likes: { round: 0.8 } },
    { details: { turn: 0, high: 0.3, sign: 'yellow', folds: 0.25, dots: 0.35 }, likes: { square: 0.8 } },
    { details: { turn: -48, high: 0.25, sign: 'site', folds: 0.85, dots: 0.8 } },
  ],
  board: [
    { details: {} },
    { details: { varnish: 'green', metal: 'gold', tracks: 1.2, parts: 42, light: 1.3 }, likes: { square: 0.8 } },
    { details: { metal: 'silver', tracks: 1.2, parts: 20, light: 1.5, varnish: 'black' }, likes: { mono: 1 } },
    { details: { varnish: 'site', metal: 'silver', tracks: 1.3, parts: 18, light: 1.5 } },
  ],
  graffiti: [
    { details: {} },
    { details: { wall: 'paint', count: 6, drips: 11, tags: 3, wear: 0.2 }, likes: { round: 1.5 } },
    { details: { wall: 'concrete', count: 4, drips: 3, tags: 4, wear: 0.15 }, likes: { square: 1 } },
  ],
  neon: [
    { details: {}, likes: { square: 1.5 } },
    { details: { frame: 'round', lines: 'on', back: 'tiles', glow: 1.1, tube: 0.95 }, likes: { round: 2 } },
    { details: { frame: 'off', lines: 'on', back: 'enamel', glow: 0.9, tube: 1 }, likes: { serif: 1 } },
    { details: { frame: 'deco', lines: 'off', back: 'tiles', glow: 1.2, tube: 0.9 }, likes: { square: 0.8 } },
  ],
};

/** The query and the route that make a page another one: advertising tags do not. */
function query(url = '') {
  try {
    const [page, route] = pageKey(url).split('#');
    return (page.split('?')[1] ?? '') + (route ? `#${route}` : '');
  } catch {
    return '';
  }
}
/** The page always gets the same variant; other pages of its site get others, also those that differ in the query alone. */
function variant(style: Style, site: Portrait) {
  const list = VARIANTS[style],
    round = Number.isFinite(site.round) ? Math.max(0, Math.min(1, site.round)) : 0.3,
    weights = list.map(
      ({ likes = {} }) =>
        1 + (likes[site.font as 'serif'] ?? 0) + (likes.round ?? 0) * round + (likes.square ?? 0) * (1 - round),
    );
  let at =
    (hash(site.host + (site.path || '') + '?' + query(site.url) + ' variant') / 2 ** 32) *
    weights.reduce((s, w) => s + w);
  return list[
    Math.max(
      0,
      weights.findIndex(w => (at -= w) < 0),
    )
  ].details;
}

const COLOURS: ColorControl[] = [
  ['a', 'Main color'],
  ['b', 'Second color'],
  ['c', 'Third color'],
  ['paper', 'Background'],
  ['ink', 'Outline'],
].map(([k, label]) => ({ key: 'colors.' + k, label, type: 'color' }));
const NAME: TextControl = { key: 'name', label: 'Name', type: 'text', max: 24 };

/** A card while its details are being filled in by key. The keys and values come from DETAILS, so the result is a Card. */
type Draft = Record<string, unknown>;

const defaults = (style: Style): Record<string, Value> => Object.fromEntries(DETAILS[style].map(d => [d.key, d.def]));
// What the menu needs to know, without what only `roll` uses.
const plain = ({ def: _def, roll: _roll, ...c }: Choice | Range): Control => c;
const controls = (style: Style): Control[] => [NAME, ...DETAILS[style].map(plain), ...COLOURS];
const colors = (site: Portrait, mode: PaletteMode = 'site'): Colors => {
  const { paper, ink, a, b, c } = contrast(palette(site, mode));
  return { paper, ink, a, b, c };
};

const chances = (site: Pick<Portrait, 'host' | 'path'>, seed: number) =>
  rng((hash(site.host + (site.path || '')) + seed * 7919) >>> 0);
/** The material of the automatic card, known before the page has been read. */
const styleFor = (site: Pick<Portrait, 'host' | 'path'>): Style =>
  STYLES[Math.floor(chances(site, 0)() * STYLES.length)][0];

// Seed 0 is the automatic card. Any other seed changes material, details, colours and arrangement; `keep` survives.
// The edge is always the material's own. It could be chosen once, so stored cards may still name another one.
function roll(site: Portrait, seed = 0, kept: Keep = {}): Card {
  seed = Math.floor(+seed) || 0;
  // Kept colours may come as { colors: { a } } or as 'colors.a', the way controls name them.
  const keep: Draft = {},
    tints: Record<string, unknown> = { ...(kept.colors as Partial<Colors> | undefined) };
  for (const k in kept)
    if (k.startsWith('colors.')) tints[k.slice(7)] = kept[k];
    else keep[k] = kept[k];
  const rnd = chances(site, seed),
    pick = <T>(a: readonly T[]) => a[Math.floor(rnd() * a.length)],
    style = (keep.style as Style | undefined) || pick(STYLES)[0],
    card: Draft = { style, seed, name: site.name, edge: 'own', ...defaults(style) };
  if (!seed) Object.assign(card, variant(style, site));
  if (style === 'engraving' && !site.blocks.some(b => b[0] === 'm')) card.lines = 'waves'; // no picture, nothing for the rings to start from
  if (style === 'water' && lab(palette(site, 'site').paper)[0] < 0.5) card.time = 'night'; // a dark site is painted at night
  if (style === 'insert') {
    // every site has a car of its own
    const n = hash(site.host + ' car');
    card.car = ['coupe', 'coupe', 'sedan', 'jeep'][n % 4];
    if (n & 8) card.turn = -(card.turn as number);
  }
  let mode: PaletteMode = 'site';
  if (seed) {
    rnd(); // the edge used to be drawn here; the step stays so that a seed keeps giving the same card
    for (const d of DETAILS[style])
      card[d.key] =
        d.type === 'choice'
          ? pick(d.roll || d.options.map(o => o[0]))
          : +(Math.round((d.roll[0] + rnd() * (d.roll[1] - d.roll[0])) / d.step) * d.step).toFixed(4);
    // The language of the print used to be drawn here, and this step stays for the same reason.
    if (style === 'receipt' || style === 'screen' || style === 'insert') rnd();
    mode = pick<PaletteMode>(['site', 'site', 'site', 'neg', 'neg', 'one']);
  }
  const col = colors(site, mode);
  if (seed && mode !== 'one') {
    const t = rnd();
    if (t < 0.3) [col.a, col.b] = [col.b, col.a];
    else if (t < 0.5) [col.b, col.c] = [col.c, col.b];
  }
  return { ...card, ...keep, style, seed, edge: 'own', colors: { ...col, ...tints } } as Card;
}

/** The same card in another material, composed for its page like an automatic one. Its name and colors stay. */
const wear = (card: Card, style: Style, site: Portrait): Card =>
  style === card.style ? card : { ...roll(site, 0, { style, name: card.name, colors: card.colors }), seed: card.seed };

function set(card: Card, key: string, value: Value): Card {
  if (key.startsWith('colors.')) return { ...card, colors: { ...card.colors, [key.slice(7)]: value } };
  return { ...card, [key]: value } as Card;
}

const get = (card: Card, key: string): Value =>
  key.startsWith('colors.')
    ? card.colors[key.slice(7) as keyof Colors]
    : (card as unknown as Record<string, Value>)[key];

// A stored card may come from an older version: unknown values fall back to the defaults.
function clean(card: Card): Card {
  const style: Style = DETAILS[card.style] ? card.style : 'tile',
    out: Draft = { ...defaults(style), ...card, style, edge: 'own' };
  for (const d of DETAILS[style]) {
    const v = out[d.key];
    if (d.type === 'choice') {
      if (!d.options.some(o => o[0] === v)) out[d.key] = d.def;
    } else out[d.key] = Number.isFinite(v) ? Math.max(d.min, Math.min(d.max, v as number)) : d.def;
  }
  return out as Card;
}

export { clean, controls, DETAILS, get, roll, STYLES, set, styleFor, VARIANTS, wear };
