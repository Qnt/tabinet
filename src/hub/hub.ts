// The collection: a grid of cards and of packs, each in a folder with its name. A pack opens on a sheet of its own in front of the grid.
import { make as el } from '../card/rows';
import type { Portrait, Style } from '../engine/types';
import { opens } from '../store/address';
import { type Group, pinOf, titleFor } from '../store/cards';
import { keepTheme, THEME, type Theme, theme, wear } from '../theme';
import { type Axis, groupCards, type Item, type Pack } from './groups';
import { type Drag, hitTest, pointerTrail } from './interaction';
import { createLabel } from './label';
import { type Box, chance, clamp, mix, type Place, sheet, shelves } from './layouts';
import { F, springs } from './motion';
import { createOpened } from './opened';
import { createPainter, FOLDER, type Glass, type Layer, MOST_WORDS, type Plate, WIDE, WORDS } from './painter';
import type { HubCard, HubSource, Outcome } from './source';
import { makeStock } from './stock';
import { thumbnails } from './textures';

const TABS: [Axis, string][] = [
  ['all', 'All'],
  ['topic', 'Topics'],
  ['site', 'Sites'],
  ['month', 'Months'],
];
type Ink = readonly [number, number, number];

/** What holds the cards of a pack: a back with the name on its tab and a clear front, see painter.ts. */
interface Folder {
  /** Opacity. */
  a: number;
  /** How far it is open, how fast that changes, where it goes. */
  x: number;
  v: number;
  to: number;
  ink: Ink;
}
/** The pack that lies in front of the grid, or is on its way there or back. */
interface Front {
  key: string;
  ink: Ink;
  /** The back of the folder in the grid and its tab; the same when it is open. */
  from: { sheet: Box; tab: Box };
  to: { sheet: Box; tab: Box };
  /** Its cards are drawn above the sheet. */
  cards: Set<Item>;
  layout: ReturnType<typeof sheet>;
}
const ROOM = 2200, // cards and doubles at once
  DOUBLES = 200,
  DEPTH = 5, // cards seen in a closed pack
  ABOVE = 1e6, // the cards of the opened pack lie above all others
  GROWN = 1.035, // a card under the pointer
  PACKED = 0.95; // a pack is a little narrower than a card
/** Materials that do not take the whole width of a card, as in materials.ts. */
const NARROW: Partial<Record<Style, number>> = { receipt: 0.8, insert: 0.876 };
/** A title inside a message. */
export const quoted = (card: HubCard) => `“${titleFor(card)}”`;
/** Height of a tab in widths of its card. */
const tall = (cw: number) => clamp(32 / cw, 0.145, 0.27);
/** How many cards of a closed pack can be leafed through under the pointer. */
const LEAVES = 10;
// Colors of the folders, for the light theme and the dark one: plain for packs that make themselves, colored for the person's own.
const PLAIN: Ink[] = [
    [0.985, 0.968, 0.945],
    [0.33, 0.262, 0.215],
  ],
  DYES: Ink[][] = [
    [
      [0.97, 0.78, 0.71],
      [0.73, 0.85, 0.93],
      [0.75, 0.88, 0.77],
      [0.97, 0.85, 0.58],
      [0.83, 0.78, 0.94],
    ],
    [
      [0.5, 0.29, 0.23],
      [0.22, 0.34, 0.44],
      [0.22, 0.37, 0.28],
      [0.47, 0.36, 0.15],
      [0.36, 0.29, 0.49],
    ],
  ];
// Existing larger collections must stay accessible while their owners make room.
const DISPLAY_LIMIT = ROOM - DOUBLES;

export { CARD_LIMIT as MOST } from '../store/limits';
export const count = (n: number) => (n === 1 ? '1 card' : `${n.toLocaleString('en-US')} cards`);
export const roomFor = (n: number) =>
  `There is room for ${n === 1 ? '1 more card' : `${n.toLocaleString('en-US')} more cards`}`;
const isItem = (v: Drag['aim']): v is Item => !!v && v !== 'out' && 'at' in v;
const plain = (s: string) => s.toLowerCase().replaceAll('ё', 'е');

export type Hub = Awaited<ReturnType<typeof createHub>>;

/** `$` finds the elements of hub.html. */
export async function createHub($: <T extends HTMLElement = HTMLElement>(id: string) => T, source: HubSource) {
  // The extension has done it already in the head of its page. Without a choice, what the page around gave stays.
  if (theme() !== 'system') wear();
  const stage = $<HTMLCanvasElement>('cards'),
    calm = matchMedia('(prefers-reduced-motion: reduce)'),
    finger = matchMedia('(any-hover: none)'),
    solidGround = matchMedia(
      '(prefers-contrast: more), (prefers-reduced-transparency: reduce), (forced-colors: active)',
    ),
    night = matchMedia('(prefers-color-scheme: dark)');
  const mac = /mac/i.test(navigator.userAgent),
    say = (text: string) => {
      $('say').textContent = text;
    };

  /** Something is being stored; the person has to know if that fails. */
  const keep = (done: Promise<void>) =>
    done.catch(e => {
      console.error(e);
      tell('Couldn’t save. Reload the page and try again');
    });

  // ---------- cards ----------
  // X, V, T: where a card is, how fast it moves, where it should be. B: the same place without the pointer's influence.
  const X = new Float32Array(ROOM * F),
    V = new Float32Array(ROOM * F),
    T = new Float32Array(ROOM * F),
    B = new Float32Array(ROOM * F),
    before = new Float32Array(ROOM * F);
  let items: Item[] = [],
    order: Item[] = [],
    groups: Group[] = [],
    nextId = 1;
  const spare = Array.from({ length: ROOM }, (_, i) => (ROOM - 1 - i) * F),
    doubles: Item[] = [],
    icons = new Map<string, Promise<CanvasImageSource | null>>();
  const real = (c: Item) => c.of ?? c;
  function item(card: HubCard, of: Item | null = null): Item {
    return {
      id: nextId++,
      card,
      of,
      at: spare.pop() as number,
      picture: source.picture(card),
      sharp: -1,
      clear: 0,
      z: 0,
      on: false,
      pack: null,
      under: false,
      lean: [0, 0],
      words: '',
    };
  }
  const first = await source.read(),
    // A graphics card that shares little memory with the rest gets fewer sharp pictures at a time.
    sharps = ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) < 4 ? 36 : 64,
    made = createPainter(stage, Math.min(first.cards.length + 24, sharps === 36 ? 80 : 128), sharps);
  if (!made) throw new Error('WebGL 2');
  const paint = made;

  // ---------- pictures ----------
  let ratio = 1,
    dark = false;
  const tiles = thumbnails(paint, source, wake, fill);
  function favicon(c: HubCard, size: number) {
    const cv = el('canvas', { className: 'fav', width: size * 2, height: size * 2 });
    cv.style.width = cv.style.height = `${size}px`;
    const x = cv.getContext('2d') as CanvasRenderingContext2D;
    const draw = (im: CanvasImageSource | null) => {
      x.clearRect(0, 0, cv.width, cv.height);
      if (!im || dark || c.pale) {
        x.fillStyle = !im ? c.card.colors.a : c.pale ? '#222' : '#fff';
        x.beginPath();
        x.roundRect(0, 0, size * 2, size * 2, 6);
        x.fill();
      }
      if (im) x.drawImage(im, 0, 0, size * 2, size * 2);
    };
    draw(null);
    const key = c.icon ? c.site + c.icon : c.page;
    let job = icons.get(key);
    if (!job) {
      job = source.icon(c).catch(() => null);
      icons.set(key, job);
      job.finally(() => icons.delete(key));
    }
    job.then(im => {
      draw(im);
      if (im instanceof ImageBitmap) queueMicrotask(() => im.close());
    });
    return cv;
  }
  // Its words go to the graphics card, so it is kept in ordinary memory.
  const pen = document
    .createElement('canvas')
    .getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  let family = 'sans-serif';

  // ---------- packs ----------
  let axis: Axis = 'all',
    query = '',
    opened: string | null = null, // the key of the opened pack
    cache: Partial<Record<Axis, ReturnType<typeof groupCards>>> = {};
  let matches: Item[] | null = null;
  const groupNames = new Map<string, string>();
  const picked = new Set<Item>();
  const sorted = (a: Axis = axis) => (cache[a] ??= groupCards(a, items, groups));
  const regroup = () => {
      cache = {};
      matches = null;
      groupNames.clear();
      for (const g of groups) groupNames.set(g.id, g.name);
      for (const c of items) c.words = '';
      if (opened && !sorted().packs.some(p => p.key === opened)) closePack();
    },
    openPack = () => (searching() ? null : (sorted().packs.find(p => p.key === opened) ?? null)),
    searching = () => !!query.trim(),
    ownOf = (c: HubCard) => groups.filter(g => c.groups.includes(g.id));
  const words = (c: Item) =>
    (c.words ||= plain(
      [
        c.card.card.name,
        c.card.home,
        c.card.title,
        c.card.called ?? '',
        c.card.page,
        c.card.topic,
        c.card.note ?? '',
        ...c.card.groups.map(id => groupNames.get(id)),
      ].join(' '),
    ));
  function invalidate(card: HubCard) {
    matches = null;
    const c = byCard.get(card);
    if (c) c.words = '';
  }
  function found() {
    if (matches) return matches;
    const q = plain(query.trim()).split(/\s+/);
    return (matches = items.filter(c => q.every(w => words(c).includes(w))));
  }

  // ---------- where every card belongs ----------
  let front: Front | null = null;
  // How far the pack has come to the front and how far everything has stepped back behind an opened card, from 0 to 1.
  const rise = { x: 0, v: 0 },
    veil = { x: 0, v: 0 },
    drift = { x: 0, v: 0 };
  /** How far the sheet was from its place when one pack gave way to another; it goes as `drift` does. */
  let slip: { sheet: Box; tab: Box; ink: number[] } | null = null;
  /** The folder of a pack on the screen and its tab. `up`: how far it is open. */
  const folderOf = ({ x, y, w }: { x: number; y: number; w: number }, wide = FOLDER.wide * 2, up = 0) => {
    const cw = w * PACKED,
      left = x - FOLDER.wide * cw,
      top = y + w * 0.02 - (FOLDER.top + FOLDER.rise * up) * cw,
      h = tall(cw) * cw;
    return {
      sheet: { x: left, y: top, w: FOLDER.wide * 2 * cw, h: (FOLDER.top + FOLDER.low) * cw },
      tab: { x: left, y: top - h, w: wide * cw, h },
    };
  };
  let W = 1,
    H = 1,
    spots: { pack: Pack; x: number; y: number; w: number }[] = [],
    hover: Item | null = null,
    keyed: Item | null = null, // chosen with the keyboard: it is `hover` too, until the pointer takes over
    walked = false, // the person went to it, it was not only given to them
    place: Item | null = null, // the last one that was chosen or opened: from here the keyboard goes on
    open: Item | null = null,
    leaf: Item[] = [], // the cards among which the open one lies, in their order
    drag: Drag | null = null;
  const scroll: Record<string, number> = {},
    limit: Record<string, number> = {},
    scroller = () => (searching() ? 'find' : (opened ?? axis)),
    pointer = { x: 0, y: 0, in: false, touch: false };
  const box = (): Box => {
    const m = W < 640 ? 16 : clamp(W * 0.03, 28, 60);
    return { x: m, y: 40, w: W - m * 2, h: H - 40 - 100 }; // the bar is below
  };
  function set(A: Float32Array, c: Item, x: number, y: number, w: number, turn: number, a: number) {
    A[c.at] = x;
    A[c.at + 1] = y;
    A[c.at + 2] = w;
    A[c.at + 3] = turn;
    A[c.at + 4] = a;
  }
  function put(c: Item, x: number, y: number, w: number, turn: number, z: number, a = 1) {
    set(B, c, x, y, w * WIDE, turn, a);
    c.z = z;
    c.on = true;
  }
  let copied = false; // the last double was not seen before: it starts where its card is
  function double(c: Item): Item | null {
    let d = doubles.find(d => !d.on && d.of === c) ?? doubles.find(d => !d.on && X[d.at + 4] < 0.01);
    if (!d) {
      if (spare.length < 8) return null;
      d = item(c.card, c);
      doubles.push(d);
      order.push(d);
    }
    copied = d.of !== c || X[d.at + 4] < 0.01;
    if (copied) {
      X.copyWithin(d.at, c.at, c.at + F);
      V.fill(0, d.at, d.at + F);
    }
    return Object.assign(d, {
      card: c.card,
      of: c,
      picture: c.picture,
      sharp: c.sharp,
      clear: c.clear,
    });
  }
  /** The top card of every closed pack: its folder goes where that card goes. */
  const crowns = new Map<string, Item>(),
    lasts = new Map<string, Item>(); // the one that is drawn last, maybe a card that is just coming in: after it comes the front
  /** Cards that were let go over a pack: they lie on top while its folder closes, then they go to their places. */
  let guest: { key: string; cards: Item[]; shut: number; end: number; in: boolean } | null = null;
  /** The cards of a closed pack lie almost straight, one on another. */
  function bundle(pack: Pack, p: Place, z: number, used: Set<Item>) {
    const w = p.w * PACKED,
      y = p.y + p.w * 0.02,
      coming = guest?.key === pack.key ? guest : null;
    pack.list.forEach((c, j) => {
      const seen = j < DEPTH,
        late = j && coming ? coming.cards.indexOf(c) : -1,
        body = !used.has(c) ? c : j < LEAVES ? double(c) : null;
      if (!body) return;
      used.add(c);
      const q = seen ? j : DEPTH - 1,
        wob = q ? chance(c.id * 7 + q) - 0.5 : 0;
      if (late >= 0) put(body, p.x, y - 1, w, 0, z + 9 - Math.min(late, 8), coming?.in ? 0 : 1);
      else put(body, p.x + wob * w * 0.045, y - q * w * 0.003, w, wob * 0.03, z - j, seen ? 1 : 0);
      // Far down in the pack nobody sees it, so it does not fly there.
      if (body !== c && !seen && copied)
        for (const A of [X, V]) for (let k = 0; k < F; k++) A[body.at + k] = A === X ? B[body.at + k] : 0;
      body.pack = pack;
      body.under = j > 0 && late < 0;
      if (!j) crowns.set(pack.key, body);
      const last = lasts.get(pack.key);
      if (!last || body.z > last.z) lasts.set(pack.key, body);
    });
  }
  // Pack members can be doubles. Remember the actual instances placed in each folder.
  const members = new Map<Pack, Item[]>();
  /** Cards on the open sheet that are seen in the grid too, with the double that stands there for them meanwhile. */
  let lent = new Map<Item, Item>(),
    laid = new Set<Item>(); // all the cards that lay on it
  /** Two pictures of one card change their parts, and nothing moves by that. */
  function swap(c: Item, d: Item) {
    if (c === carried || d.of !== c) return;
    for (const A of [X, V]) for (let k = 0; k < F; k++) [A[c.at + k], A[d.at + k]] = [A[d.at + k], A[c.at + k]];
  }
  function plan() {
    members.clear();
    windowAt = NaN;
    const b = box(),
      key = scroller();
    for (const c of order) {
      c.on = false;
      c.pack = null;
      c.under = false;
    }
    spots = [];
    crowns.clear();
    lasts.clear();
    let usual = 0; // how wide the largest cards of the grid are
    const used = new Set<Item>(),
      was = lent,
      lay = laid,
      inside = openPack();
    lent = new Map();
    laid = new Set(inside?.list);
    if (searching()) {
      const list = found(),
        l = shelves(0, list.length, b);
      limit.find = l.rest;
      list.forEach((c, i) => {
        const p = l.places[i];
        put(c, p.x, p.y - scroll.find, p.w, 0, i);
      });
    } else {
      const { packs, loose, pinned } = sorted(),
        l = shelves(packs.length, loose.length, b, pinned),
        s = scroll[axis] ?? 0;
      limit[axis] = l.rest;
      for (const p of l.places) usual = Math.max(usual, p.w);
      // First the cards themselves: of a pinned one that also lies in a pack, the double lies there.
      loose.forEach((c, i) => {
        const p = l.places[packs.length + i];
        put(c, p.x, p.y - s, p.w, 0, i - 9999);
        used.add(c);
      });
      packs.forEach((pack, i) => {
        const p = { ...l.places[i], y: l.places[i].y - s };
        spots.push({ pack, x: p.x, y: p.y, w: p.w });
        if (pack !== inside) bundle(pack, p, (packs.length - i) * 1000, used);
      });
    }
    if (inside) {
      // It lies on a sheet of its own in front of the grid, which stays as it is behind.
      const l = sheet(inside.list.length, W, H, usual || 200),
        s = scroll[key],
        spot = spots.find(s => s.pack === inside) ?? { x: W / 2, y: H / 2, w: 200 };
      limit[key] = l.rest;
      front = {
        key: inside.key,
        ink: inkOf(inside.own),
        from: folderOf(spot, wordsOf(inside)?.wide, front?.key === inside.key ? 0 : folders.get(inside.key)?.x),
        to: { sheet: { ...l.sheet, y: l.sheet.y - s }, tab: { ...l.tab, y: Math.max(STUCK, l.tab.y - s) } },
        cards: new Set(inside.list),
        layout: l,
      };
      inside.list.forEach((c, i) => {
        const p = l.places[i],
          body = used.has(c) ? double(c) : c;
        // In the pack lies the card itself, its double stays behind.
        if (body && body !== c) {
          lent.set(c, body);
          // It was not on the sheet yet: it comes out of the folder, also when it was too far down there to be seen.
          if (!lay.has(c) && c !== carried) {
            if (copied) {
              set(X, c, spot.x, spot.y + spot.w * 0.02, spot.w * PACKED * WIDE, 0, 0);
              V.fill(0, c.at, c.at + F);
            } else swap(c, body);
          }
          const { pack, under, z } = c;
          set(B, body, B[c.at], B[c.at + 1], B[c.at + 2], B[c.at + 3], B[c.at + 4]);
          Object.assign(body, { on: true, pack, under, z });
          for (const map of [crowns, lasts]) for (const [key, top] of map) if (top === c) map.set(key, body);
          c.pack = null;
          c.under = false;
        }
        put(c, p.x, p.y - scroll[key], p.w, 0, ABOVE + inside.list.length - i);
      });
    } else if (front) {
      // On its way back while the grid is scrolled: the sheet and its tab go with the grid, as its cards do.
      const spot = spots.find(s => s.pack.key === front?.key);
      if (spot) {
        const { from, to } = front;
        front.from = folderOf(spot, wordsOf(spot.pack)?.wide);
        const d = front.from.sheet.y - from.sheet.y;
        front.to = { sheet: { ...to.sheet, y: to.sheet.y + d }, tab: { ...to.tab, y: to.tab.y + d } };
      }
    }
    // The sheet is gone: the card is the one in the grid again, the double goes into the folder.
    for (const [c, d] of was) if (!lent.has(c) && !inside?.list.includes(c)) swap(c, d);
    // Cards that do not belong here vanish where they are; a double goes back to its card.
    for (const c of order)
      if (!c.on) {
        const from = c.of?.on ? c.of.at : c.at,
          S = from === c.at ? T : B;
        set(B, c, S[from], S[from + 1], S[from + 2], S[from + 3], 0);
        c.z = -1e5;
      }
    for (const c of order)
      if (c.on && c.pack) {
        const list = members.get(c.pack);
        if (list) list.push(c);
        else members.set(c.pack, [c]);
      }
    T.set(B);
    leafed.clear();
    influence();
    rescan = true;
    order.sort((p, q) => p.z - q.z);
    names();
    wake();
  }
  // The opened card, the one under the pointer and those in the hand. The others never move because of them.
  function restoreTarget(c: Item) {
    for (let k = 0; k < F; k++) T[c.at + k] = B[c.at + k];
  }
  function activate(c: Item) {
    if (!rescan && !active.includes(c)) active.push(c);
  }
  function influence() {
    if (open) {
      const s = face.spot();
      set(T, open, s.x + s.w / 2, s.y + s.h / 2, s.w * WIDE, 0, 1);
      return;
    }
    if (drag?.held) {
      const { x, y, dx, dy, aim } = drag,
        w = drag.w * (aim && aim !== 'out' ? 0.84 : 1); // ready to go in
      drag.held.forEach((c, j) => {
        const k = Math.min(j, 4);
        set(T, c, x + dx * w + k * 7, y + dy * w - k * 5, w * WIDE, k * 0.04, j < 5 ? 1 : 0);
        c.z = ABOVE * 2 - j;
      });
    } else if (hover?.on && !hover.pack) T[hover.at + 2] = B[hover.at + 2] * GROWN;
    // The folder does not move its cards. Only the one that is leafed to comes to the front, and those above it stay there.
    for (const { list, i } of leafed.values()) {
      const at = list[0].at;
      for (let j = 1; j <= i; j++) for (let k = 0; k < 4; k++) T[list[j].at + k] = B[at + k];
    }
  }
  // A hand on the view moves the cards exactly as far as it moved: no spring stands between them.
  function directly(change: () => void) {
    const was = new Set(order.filter(c => c.on));
    before.set(B);
    change();
    plan();
    for (const c of order)
      if (c.on && was.has(c) && !drag?.members?.has(c))
        for (let k = 0; k < F; k++) X[c.at + k] += B[c.at + k] - before[c.at + k];
  }

  /** The same for a list that is only scrolled: everything moves by the same distance, so there is nothing to lay out. */
  function scrollTo(to: number) {
    const k = scroller(),
      by = to - (scroll[k] ?? 0);
    if (!by) {
      // At the end of the list; the card that was under the pointer still lies down.
      T.set(B);
      influence();
      return wake();
    }
    pace = Math.max(pace, Math.abs(by) * 60);
    ahead = Math.sign(by);
    if (front && opened === front.key && !guest && !open && !drag?.held) {
      // Keep the grid and its doubles still. Use absolute positions to avoid rounding drift.
      const { layout, cards, to: target } = front;
      scroll[k] = to;
      target.sheet.y = layout.sheet.y - to;
      target.tab.y = Math.max(STUCK, layout.tab.y - to);
      let j = 0;
      for (const c of cards) {
        const i = c.at + 1,
          was = B[i];
        B[i] = layout.places[j++].y - to;
        X[i] += B[i] - was;
      }
      T.set(B);
      influence();
      return wake();
    }
    if (opened || front || guest || open || drag?.held) {
      directly(() => {
        scroll[k] = to;
      });
      return;
    }
    scroll[k] = to;
    for (const c of order)
      if (c.on) {
        B[c.at + 1] -= by;
        X[c.at + 1] -= by;
      }
    for (const s of spots) s.y -= by;
    T.set(B);
    influence();
    names();
    wake();
  }

  // ---------- folders ----------
  const AJAR = 0.15, // how far a folder opens under the pointer: enough to see that it is the one
    WIDE_OPEN = 0.42, // and for a card that comes in
    STUCK = 10, // the tab of an opened pack goes no higher than this
    folders = new Map<string, Folder>(),
    inkOf = (g: Group | null): Ink => {
      const theme = dark ? 1 : 0;
      if (!g) return PLAIN[theme];
      let n = 0;
      for (const ch of g.id) n = (Math.imul(n, 31) + ch.charCodeAt(0)) | 0;
      return DYES[theme][Math.floor(chance(n) * DYES[theme].length)];
    };
  const folderKeys = new Set<string>();
  function divide(dt: number, now: number) {
    const aim = drag?.held ? drag.aim : null,
      seen = folderKeys;
    seen.clear();
    const want = (key: string, up: number, ink: Ink) => {
      seen.add(key);
      let b = folders.get(key);
      if (!b) {
        b = { a: 0, x: 0, v: 0, to: 0, ink };
        folders.set(key, b);
      }
      b.to = up;
      b.ink = ink;
    };
    for (const { pack } of spots) {
      const wide = aim === pack || (guest?.key === pack.key && now < guest.shut);
      want(pack.key, wide || opened === pack.key ? WIDE_OPEN : hover?.pack === pack ? AJAR : 0, inkOf(pack.own));
      if (keyed && keyed === hover && keyed.pack === pack)
        Object.assign(folders.get(pack.key) ?? {}, { x: AJAR, v: 0 }); // keys do not animate
    }
    if (isItem(aim)) want(`card ${aim.id}`, WIDE_OPEN, PLAIN[dark ? 1 : 0]);
    let more = false;
    for (const [key, b] of folders) {
      const live = seen.has(key),
        a = live ? 1 : 0;
      if (!live) b.to = 0;
      b.a += (a - b.a) * (1 - Math.exp(-dt * (calm.matches ? 99 : live ? 15 : 20)));
      more = come(b, b.to, dt) || more;
      if (Math.abs(a - b.a) > 0.004) more = true;
      else {
        b.a = a;
        if (!live) folders.delete(key);
      }
    }
    return more;
  }
  /** Cards were let go over this pack. */
  function welcome(key: string, cards: Item[], ms: number) {
    if (calm.matches) return;
    const now = performance.now();
    guest = { key, cards, shut: now + ms, end: now + ms + 480, in: false };
  }
  function visit(now: number) {
    if (!guest) return false;
    // The card gives way to the one that is on top.
    if (!guest.in && now > guest.shut + 260) {
      guest.in = true;
      plan();
    }
    if (now > guest.end) {
      guest = null;
      plan();
    }
    return true;
  }

  // ---------- leafing through a closed pack ----------
  // The pointer goes across the folder and the card at that place is seen through the front. One card gives way to
  // another in place; those between them never show, so a quick hand gets one change and not a cascade.
  let riffle: { pack: Pack; i: number; at: number } | null = null;
  /** `tips`: how far each card of `list` is gone, from 0 to 1. `solid`: the first one that hides all the others. */
  interface Leafed {
    list: Item[];
    tips: Map<Item, number>;
    i: number;
    solid: number;
  }
  const leafed = new Map<string, Leafed>();
  function leaves(pack: Pack, i: number) {
    let l = leafed.get(pack.key);
    if (!l) {
      const list = [...(members.get(pack) ?? [])].sort((a, b) => b.z - a.z).slice(0, LEAVES + DEPTH);
      if (!list.length) return;
      // Laid out anew under a still pointer it is where it was.
      l = { list, tips: new Map(list.map((c, j) => [c, j < i ? 1 : 0])), i, solid: i };
      leafed.set(pack.key, l);
    }
    l.i = Math.min(i, l.list.length - 1);
  }
  function thumb(dt: number, now: number) {
    const pack = pointer.in && !pointer.touch && !keyed && !drag && !open && !guest ? hover?.pack : null;
    let turned = false,
      more = false;
    if ((riffle?.pack ?? null) !== (pack ?? null)) {
      riffle = pack ? { pack, i: 0, at: now + 180 } : null; // a pointer that only passes by changes nothing
      turned = leafed.size > 0;
    }
    const s = riffle && spots.find(s => s.pack === riffle?.pack);
    if (riffle && s) {
      const n = Math.min(s.pack.list.length, LEAVES),
        to = clamp(Math.floor(((pointer.x - s.x) / s.w + 0.5) * n), 0, Math.max(0, n - 1));
      if (to !== riffle.i) {
        more = true;
        if (now >= riffle.at) {
          leaves(riffle.pack, riffle.i);
          riffle.i = to;
          riffle.at = now + 70;
          turned = true;
        }
      }
      if (riffle.i || leafed.has(riffle.pack.key)) leaves(riffle.pack, riffle.i);
    }
    for (const [key, l] of leafed) {
      if (key !== riffle?.pack.key) l.i = 0;
      // Restore before dropping the last leaf, including with reduced motion.
      if (turned)
        for (const c of l.list) {
          restoreTarget(c);
          activate(c);
        }
      let hidden = false; // under a card that is whole nobody sees a change, so it is made at once
      l.list.forEach((c, j) => {
        const x = l.tips.get(c) ?? 0,
          to = j < l.i ? 1 : 0;
        let next = to;
        if (x !== to && !hidden && !calm.matches) {
          // One that lies further down waits until it is covered.
          next = j > l.i && x === 1 ? 1 : x + (to - x) * (1 - Math.exp(-dt * 16));
          if (Math.abs(to - next) < 0.004) next = to;
          else more = true;
        }
        l.tips.set(c, next);
        hidden ||= x === 0;
      });
      l.solid = l.list.findIndex(c => !l.tips.get(c));
      if (!l.i && !l.solid && !more) leafed.delete(key);
    }
    if (turned) influence();
    return more;
  }

  // ---------- motion ----------
  const active: Item[] = [];
  let rescan = true;
  let stillBehind: Item | null = null;
  let running = 0,
    last = 0,
    glide = 0, // speed of a list that was let go, points a second
    gentle = 0, // until this moment everything is changing places
    pace = 0; // how fast the list is scrolled, points a second
  function wake() {
    stillBehind = null;
    if (running) return;
    last = 0;
    running = requestAnimationFrame(tick);
  }
  const move = (ms = 450) => {
    gentle = performance.now() + ms;
  };
  function come(o: { x: number; v: number }, to: number, dt: number) {
    if (o.x === to && !o.v) return false;
    const n = Math.ceil(dt / 0.009),
      t = dt / n,
      w = 16;
    for (let q = 0; q < n; q++) {
      o.v += ((to - o.x) * w * w - 2 * w * o.v) * t;
      o.x += o.v * t;
    }
    if (calm.matches || (Math.abs(to - o.x) < 0.002 && Math.abs(o.v) < 0.03)) {
      o.x = to;
      o.v = 0;
    }
    return true;
  }
  function inertia(dt: number) {
    const k = scroller(),
      goal = clamp(scroll[k] ?? 0, 0, limit[k] ?? 0),
      off = goal - (scroll[k] ?? 0);
    if (drag || open) return false;
    if (glide && !calm.matches) {
      const d = (glide * (1 - Math.exp(-dt * 3.6))) / 3.6;
      glide *= Math.exp(-dt * 3.6);
      if (Math.abs(glide) < 14 || off) glide = 0;
      pan(d);
      return true;
    }
    glide = 0;
    if (!off) return false;
    scrollTo(Math.abs(off) < 0.4 ? goal : (scroll[k] ?? 0) + off * (1 - Math.exp(-dt * 14)));
    return true;
  }
  function pan(dy: number) {
    const k = scroller(),
      v = scroll[k] ?? 0,
      past = (v < 0 && dy > 0) || (v > (limit[k] ?? 0) && dy < 0);
    scrollTo(v - dy * (past ? 0.35 : 1));
  }
  function tick(now: number) {
    running = 0;
    const dt = Math.min(last ? (now - last) / 1000 : 1 / 60, 0.05);
    last = now;
    let more = inertia(dt);
    more = thumb(dt, now) || more;
    more =
      springs(
        dt,
        now,
        {
          order: rescan ? order : active,
          X,
          V,
          T,
          gentle,
          drag,
          open,
          hover,
          pointer: keyed && hover === keyed ? { ...pointer, in: false } : pointer,
          calm: calm.matches,
        },
        active,
      ) || more;
    rescan = false;
    more = visit(now) || more;
    more = divide(dt, now) || more;
    more = come(rise, opened ? 1 : 0, dt) || more;
    more = come(veil, open ? 1 : 0, dt) || more;
    more = come(drift, 0, dt) || more;
    settled();
    pace = pace < 30 ? 0 : pace * Math.exp(-dt * 12);
    more = bring() || !!pace || more;
    const live = carry(dt, now);
    more = lighten(dt) || more;
    // Once the tile is gone, only the live canvas changes as it gains depth.
    // Keep the last grid frame until input, a texture or a layout wakes it.
    const covered = open && veil.x === 1 && !face.tile().on ? open : null;
    if (!covered || stillBehind !== covered || more) {
      more = draw(dt, now) || more;
      stillBehind = more ? null : covered;
    }
    label.follow();
    if (more || live) running ||= requestAnimationFrame(tick);
  }

  // A graphics card that does not keep up gets fewer pixels while everything moves fast; at rest it always draws all of them.
  let best = 1 / 30, // the shortest time between two frames so far, seconds
    tired = 0,
    weak = false,
    light = false;
  function lighten(dt: number) {
    const rush = pace > 60 || Math.abs(veil.v) > 0.05 || Math.abs(rise.v) > 0.05;
    if (rush && !weak && ratio > 1.2) {
      best = Math.max(1 / 125, Math.min(best, dt));
      tired = Math.max(0, tired + (dt > Math.max(best * 1.6, 0.0125) ? 1 : -0.5));
      weak = tired > 14;
    }
    const now = rush && weak;
    if (now === light) return light;
    light = now;
    paint.size(W, H, light ? Math.max(1, ratio * 0.7) : ratio);
    return true;
  }
  /** The live card goes where the tile goes, to its place and back. */
  let carried: Item | null = null;
  function carry(dt: number, now: number) {
    if (open) carried = open;
    if (!carried) return false;
    const i = carried.at,
      far = open ? Math.abs(X[i] - T[i]) + Math.abs(X[i + 1] - T[i + 1]) + Math.abs(X[i + 2] - T[i + 2]) : 0,
      more = face.frame({ x: X[i], y: X[i + 1], w: X[i + 2], a: X[i + 4] }, far, dt, now);
    if (!face.busy()) carried = null;
    return more;
  }

  // ---------- drawing ----------
  const holders: (string | null)[] = Array(sharps).fill(null),
    loading = new Set<string>(),
    without = new Set<string>(); // there is no sharp picture
  const mark = [1, 158 / 255, 77 / 255, 1], // --accent in hub.css
    brink = [0.66, 0.32, 0.08, 1]; // a thin darker line around it: apricot alone is too pale on the light ground
  let line = [0, 0, 0],
    ground = [1, 1, 1],
    sheetInk = [1, 1, 1]; // the sheet of an opened pack
  /** The card that is going back to its place from being open. */
  let landing: Item | null = null;
  // The grid and the open sheet each move as a unit. Keep z order and include
  // the predicted stopping point plus a screen of slack in either direction.
  const nearby: Item[] = [],
    behind = new Set<Pack>();
  let windowAt = NaN,
    reach = 0;
  function aroundView() {
    if (order.length < 120 || guest || drag?.held || (front && front.key !== opened)) return order;
    const offset = scroll[scroller()] ?? 0,
      lead = Math.abs(glide) / 3.6;
    if (!Number.isFinite(windowAt) || Math.abs(offset - windowAt) + lead > reach) {
      windowAt = offset;
      reach = H + lead;
      nearby.length = 0;
      for (const c of order) {
        if (!c.on) continue;
        const i = ((c.pack && crowns.get(c.pack.key)) || c).at;
        if (Math.abs(B[i + 1] - H / 2) <= 1.5 * H + reach + 2 * B[i + 2]) nearby.push(c);
      }
    }
    return nearby;
  }
  function candidates() {
    // A card in flight can still be visible far from its destination. The
    // open card and a loose hover target are drawn separately on top.
    if (rescan || active.some(c => c !== open && (c !== hover || c.pack))) return order;
    return aroundView();
  }
  function draw(dt: number, now: number) {
    const visible = candidates();
    behind.clear();
    const { data: D, STRIDE, MOST } = paint,
      layers: Layer[] = [{ plates: plates(), cards: 0 }],
      above = front?.cards,
      up = front ? rise.x : 0;
    if (open) landing = open;
    else if (!veil.x) landing = null;
    const top = open ?? drag?.held?.[0] ?? carried ?? landing ?? (hover && !hover.pack ? hover : null);
    let n = 0,
      more = false;
    /** What the back and the front of a folder have in common; -1 when it can't be seen. */
    const part = (b: Folder, at: ReturnType<typeof placed>, a: number) => {
      if (b.a * a < 0.01 || n >= MOST || at.y < -at.w || at.y > H + at.w) return -1;
      const d = n++ * STRIDE;
      D[d] = at.x;
      D[d + 1] = at.y;
      D[d + 2] = at.w;
      D[d + 3] = 0;
      D[d + 7] = b.a * a;
      D[d + 9] = D[d + 10] = 0;
      return d;
    };
    const rear = (b: Folder, at: ReturnType<typeof placed>, a: number, pack: Pack | null) => {
      const d = part(b, at, a);
      if (d < 0) return;
      const words = pack && wordsOf(pack);
      D.set(b.ink, d + 4);
      D[d + 8] = (words ? 2 + words.layer : 1) + b.x * 0.99;
      D[d + 11] = Math.floor((words?.wide ?? 0.5) * 1000) + tall(at.w / WIDE);
    };
    /** The clear front. `seen`: the card right under it. With `soft` only what the plastic makes of that card is drawn. */
    const channel = (v: number) => Math.round(mix(v, 1, dark ? 0.2 : 0.45) * 127);
    const lid = (b: Folder, at: ReturnType<typeof placed>, a: number, seen: Item | null, soft = 0) => {
      const d = part(b, at, a);
      if (d < 0) return;
      D[d + 4] = -1;
      // Clear plastic is paler than the back, which is as thick as two sheets.
      D[d + 5] = channel(b.ink[0]) * 16384 + channel(b.ink[1]) * 128 + channel(b.ink[2]);
      D[d + 6] = b.x;
      D[d + 8] = 1000;
      D[d + 11] = soft;
      if (seen) tiles.use(real(seen).picture, real(seen).card, d + 4);
    };
    const aloft = (c: Item) => c === open || c === carried || c === landing;
    const placed = (c: Item, back: number, X_ = X) => {
      const near = 1 - 0.05 * back;
      return {
        x: W / 2 + (X_[c.at] - W / 2) * near,
        y: H / 2 + (X_[c.at + 1] - H / 2) * near,
        w: X_[c.at + 2] * near,
        turn: X_[c.at + 3],
      };
    };
    /** The place of a folder is that of its top card, unless this one has left it to be opened. */
    const seat = (crown: Item, back: number) => (aloft(crown) ? placed(crown, back, B) : placed(crown, back));
    // `back`: how far the card has stepped back behind the opened pack. `bare`: only its folder, the card is drawn later.
    const add = (c: Item, back = 0, bare = false) => {
      const { pack } = c,
        b = pack ? pack.key !== front?.key && folders.get(pack.key) : folders.get(`card ${c.id}`),
        top = pack ? crowns.get(pack.key) : c;
      if (!b || !top) return card(c, back);
      const at = seat(top, back),
        a = (aloft(top) ? B : X)[top.at + 4];
      // The back comes before the lowest card of the pack, the front after the last one.
      if (!pack || !behind.has(pack)) rear(b, at, a, pack);
      if (pack) behind.add(pack);
      if (!bare) card(c, back);
      // While cards change, each is soft by itself, so the picture in the plastic changes together with them.
      const l = pack && leafed.get(pack.key),
        tip = l?.tips.get(c) ?? 1;
      if (l && tip < 1 && l.list.indexOf(c) <= l.solid) lid(b, at, a * (1 - tip), c, 1);
      if (!pack || lasts.get(pack.key) === c) lid(b, at, a, l ? null : c);
    };
    const card = (c: Item, back: number) => {
      const l = c.pack && leafed.get(c.pack.key),
        tip = l?.tips.get(c),
        i = c.at,
        a = tip === undefined ? X[i + 4] : 1 - tip;
      if (a < 0.008 || (!back && (X[i + 1] < -X[i + 2] || X[i + 1] > H + X[i + 2]))) return;
      const { x, y, w } = placed(c, back);
      if (w < 2 || y < -w || y > H + w || x < -w || x > W + w || n >= MOST) return;
      const live = c === carried ? face.tile() : null; // the live card lies over it
      if (live && !live.on) return;
      const px = w * ratio;
      const own = real(c),
        sharp = own.sharp >= 0 && holders[own.sharp] === own.picture;
      if (sharp && own.clear < 1) {
        own.clear = Math.min(1, own.clear + dt * 7);
        more = true;
      }
      const d = n++ * STRIDE;
      D[d] = x;
      D[d + 1] = y;
      D[d + 2] = w;
      D[d + 3] = X[i + 3];
      tiles.use(own.picture, own.card, d + 4);
      D[d + 5] = sharp ? own.sharp : 0;
      D[d + 6] = sharp && px > 190 ? own.clear * (1 - back) : 0;
      D[d + 7] = a;
      D[d + 8] = -back;
      D[d + 9] = c.lean[0];
      D[d + 10] = c.lean[1];
      D[d + 11] = c.under && !aloft(c) && !(l && l.list.indexOf(c) <= l.i && l.i) ? 1 : live ? 1 - live.shadow : 0;
    };
    const next = (plates: Plate[]) => layers.push({ plates, cards: n });
    const all = (ink: readonly number[], a: number): Plate => ({
      x: -2,
      y: -2,
      w: W + 4,
      h: H + 4,
      ink: [...ink, a],
      round: 0,
    });
    // The cards in the hand lie over the pins too.
    const hand = drag?.held && drag.members;
    for (const c of visible)
      if (!above?.has(c) && !hand?.has(c)) {
        if (c !== top) add(c, up);
        else if (c.pack && aloft(c)) add(c, up, true);
      }
    // A pack that holds nothing yet still has its folder.
    for (const { pack, x, y, w } of spots) {
      const b = folders.get(pack.key),
        near = 1 - 0.05 * up;
      if (!b || pack.list.length || pack.key === front?.key || y < -w || y > H + w) continue;
      const at = { x: W / 2 + (x - W / 2) * near, y: H / 2 + (y + w * 0.02 - H / 2) * near };
      const place = { ...at, w: w * PACKED * WIDE * near, turn: 0 };
      rear(b, place, 1, pack);
      lid(b, place, 1, null);
    }
    /** The head of a pin, `d` wide. */
    const tack = (x: number, y: number, d: number, a: number): Plate[] => {
      const dot = (dx: number, dy: number, size: number, ink: number[], soft = 0): Plate => ({
        x: x + (dx - size / 2) * d,
        y: y + (dy - size / 2) * d,
        w: size * d,
        h: size * d,
        ink,
        round: d,
        soft: soft * d,
      });
      if (a < 0.02 || y < -d * 2 || y > H + d * 2) return [];
      return [
        dot(0.06, 0.34, 0.9, [0, 0, 0, 0.42 * a], 0.22),
        dot(0, 0, 1, [0.76, 0.4, 0.13, a]),
        dot(0, -0.035, 0.93, [mark[0], mark[1], mark[2], a]),
        dot(-0.13, -0.17, 0.3, [1, 0.9, 0.78, 0.75 * a]),
      ];
    };
    const pinIn = (c: Item, back = 0, a = 1) => {
      if (c.pack || !real(c).card.pinned) return [];
      const { x, y, w } = placed(c, back),
        cw = w / WIDE;
      return tack(x, y - cw * 0.57, clamp(cw * 0.085, 10, 19), X[c.at + 4] * a * (1 - 0.6 * back));
    };
    const pins = visible.flatMap(c =>
      c === top || c === drag?.aim || above?.has(c) || hand?.has(c) ? [] : pinIn(c, up),
    );
    // That of a pack is on its tab, after the count: anywhere lower it would hold the cards in.
    for (const { pack, x, y, w } of spots) {
      const b = folders.get(pack.key);
      if (!pack.own?.pinned || !b || pack.key === front?.key) continue;
      const near = 1 - 0.05 * up,
        crown = crowns.get(pack.key),
        at = crown
          ? seat(crown, up)
          : { x: W / 2 + (x - W / 2) * near, y: H / 2 + (y + w * 0.02 - H / 2) * near, w: w * PACKED * WIDE * near },
        cw = at.w / WIDE,
        d = sizeOf(cw) * HEAD;
      pins.push(
        ...tack(
          at.x + ((wordsOf(pack)?.wide ?? 0.5) - FOLDER.wide) * cw - edgeOf(cw) - d / 2,
          at.y - (FOLDER.top + FOLDER.rise * b.x + tall(cw) / 2) * cw,
          d,
          b.a * (crown ? X[crown.at + 4] : 1) * (1 - 0.6 * up),
        ),
      );
    }
    if (pins.length) next(pins);
    if (hand) for (const c of visible) if (c !== top && !above?.has(c) && hand.has(c)) add(c);
    if (front) {
      const { from } = front,
        k = up,
        { x, y, w, h } = sheetAt(front, k),
        round = mix(8, 26, k),
        shade = dark ? 0.55 : 0.24,
        on = spots.some(s => s.pack.key === front?.key) ? 1 : clamp(k * 5, 0, 1);
      next([
        all(ground, 0.5 * k),
        { x, y: y + 18 * k, w, h, ink: [0, 0, 0, shade * k], round, soft: 34 },
        { x, y, w, h, ink: [...leafInk(k), on], round, stock: true },
        // Under the tab the corner is not round, until the sheet has gone up behind it.
        ...(loose(k) ? [] : [{ x, y, w: round * 2, h: round * 2, ink: [...leafInk(k), on], round: 0, stock: true }]),
        // The cards stand out from the sheet.
        ...visible
          .filter(c => above?.has(c) && c !== top && X[c.at + 4] > 0.3 && Math.abs(X[c.at + 1] - H / 2) < H)
          .map(c => shadow(c, k * 0.4)),
        ...flashing(true),
      ]);
      for (const c of visible) if (c !== top && above?.has(c) && !hand?.has(c)) add(c);
      const inside = visible.flatMap(c =>
        c !== top && above?.has(c) && !hand?.has(c) ? pinIn(c, 0, clamp(k * 3 - 2, 0, 1)) : [],
      );
      if (inside.length) next(inside);
      if (hand) for (const c of visible) if (c !== top && above?.has(c) && hand.has(c)) add(c);
      // The front of the folder goes as the pack opens and is back when its cards are.
      const b = folders.get(front.key),
        cw = from.sheet.w / FOLDER.wide / 2;
      if (b && k < 0.3 && on === 1)
        lid(
          b,
          { x: x + from.sheet.w / 2, y: y + FOLDER.top * cw, w: cw * WIDE, turn: 0 },
          1 - k / 0.3,
          crowns.get(front.key) ?? null,
        );
      tab(k);
    }
    if (top) {
      if (veil.x) next([all(ground, 0.9 * veil.x)]);
      // On its way to being open it is lifted; there, as in the grid, it has only its own shadow, the same as the live card.
      const k = drag?.held
        ? 1
        : open || landing
          ? 4 * veil.x * (1 - veil.x) * (top === carried ? face.tile().shadow : 1)
          : clamp((X[top.at + 2] / Math.max(1, B[top.at + 2]) - 1) * 24, 0, 1);
      const around = top === hover ? ring() : [];
      if (k > 0.02) around.push(shadow(top, k));
      if (around.length) next(around);
      if (aloft(top)) card(top, 0);
      else add(top);
      // The live card has no pin.
      const its = pinIn(top, 0, 1 - clamp(veil.x * 4, 0, 1));
      if (its.length) next(its);
    }
    sharpen(top, visible);
    tiles.flush();
    paint.frame(n, layers, panes(now));
    if (flash && flash.until < now) flash = null;
    return more || shifts || !!flash;
  }
  // The glass of the bars is drawn here, with the cards; the page lays the buttons over it.
  const bars = [$('bar'), $('chosen')];
  let glass: Glass[] = [],
    shifts = true, // the bars fade or change their size
    until = 0; // so long at least
  const shift = () => {
    shifts = true;
    until = performance.now() + 100;
    wake();
  };
  function panes(now: number): Glass[] {
    if (shifts) {
      shifts = now < until || bars.some(b => b.getAnimations().length);
      glass = bars.map(b => {
        const { left, top, width, height } = b.getBoundingClientRect(),
          css = width ? getComputedStyle(b) : null;
        return {
          x: left,
          y: top,
          w: width,
          h: height,
          round: css ? Number.parseFloat(css.borderTopLeftRadius) || 0 : 0,
          a: css ? Number(css.opacity) : 0,
        };
      });
    }
    return glass;
  }
  $('foot-bar').addEventListener('transitionrun', e => {
    if ((e as TransitionEvent).propertyName === 'opacity' && bars.includes(e.target as HTMLElement)) shift();
  });
  const outline = new ResizeObserver(shift);
  for (const b of bars) outline.observe(b);
  function shadow(c: Item, k: number): Plate {
    const cw = X[c.at + 2] / WIDE,
      w = cw * (NARROW[c.card.card.style] ?? 1);
    return {
      x: X[c.at] - w / 2,
      y: X[c.at + 1] - cw * 0.6 + cw * 0.05 * k,
      w,
      h: cw * 1.2,
      ink: [0, 0, 0, k * X[c.at + 4] * (dark ? 0.5 : 0.26)],
      round: cw * 0.06,
      soft: cw * 0.07,
    };
  }
  const between = (a: Box, b: Box, k: number): Box => ({
    x: mix(a.x, b.x, k),
    y: mix(a.y, b.y, k),
    w: mix(a.w, b.w, k),
    h: mix(a.h, b.h, k),
  });
  /** The sheet of an opened pack: the color of its folder, only calmer, since much of it is seen. */
  const leafInk = (k: number) =>
    (front?.ink ?? sheetInk).map((v, i) => mix(v, sheetInk[i], 0.45 * k) + (slip ? slip.ink[i] * drift.x : 0));
  const slipped = (b: Box, by?: Box): Box =>
    by ? { x: b.x + by.x * drift.x, y: b.y + by.y * drift.x, w: b.w + by.w * drift.x, h: b.h + by.h * drift.x } : b;
  /** Where the sheet of a pack and its tab are at this moment. */
  const sheetAt = ({ from, to }: Front, k: number) => slipped(between(from.sheet, to.sheet, k), slip?.sheet);
  const tabAt = ({ from, to }: Front, k: number) =>
    slipped(between(from.tab, { ...to.tab, w: Math.min(tabWide, to.tab.w) }, k), slip?.tab);
  /** The colors of a tab for the style sheet, as in painter.ts. */
  const dye = (ink: readonly number[]) => {
    const css = (c: readonly number[]) => `rgb(${c.map(v => Math.round(v * 255)).join(' ')})`,
      pale = ink[0] * 0.3 + ink[1] * 0.6 + ink[2] * 0.1 > 0.5;
    return `--paper:${css(ink)};--words:${pale ? css([ink[0] * 0.19, ink[1] * 0.15, ink[2] * 0.13]) : '#fff7f0'}`;
  };
  /** How far the sheet has gone up behind the tab, px. */
  const risen = (k: number) => (front ? Math.max(0, mix(0, front.to.tab.y + front.to.tab.h - front.to.sheet.y, k)) : 0);
  /** The tab leaves the sheet as the first cards reach it: from 0 to 1, by the scrolling itself. */
  const loose = (k: number) => clamp((risen(k) - (W < 640 ? 8 : 28)) / 26, 0, 1);
  let tabStyle = '',
    tabWide = 200; // as its words and buttons need
  /** The tab of the opened pack: it goes with the sheet, stays at the top of the page and can be written on. */
  function tab(k: number) {
    if (!front) return;
    const S = $('inside'),
      { from } = front,
      { x, y, w, h } = tabAt(front, k),
      cw = from.sheet.w / FOLDER.wide / 2,
      left = !opened && !spots.some(s => s.pack.key === front?.key); // there is no pack to go back to
    if (S.hidden) S.hidden = false;
    const style = `transform:translate(${(x + 10 * loose(k)).toFixed(1)}px,${y.toFixed(1)}px);width:${w.toFixed(1)}px;height:${h.toFixed(1)}px;opacity:${((left ? k : 1) * (1 - veil.x)).toFixed(2)};--k:${clamp(k * 2 - 1, 0, 1).toFixed(2)};--size:${mix(sizeOf(cw), 17, k).toFixed(1)}px;--pad:${mix(edgeOf(cw), 18, k).toFixed(1)}px;--risen:${Math.min(risen(k), h).toFixed(1)}px;--loose:${loose(k).toFixed(3)};${dye(leafInk(k))}`;
    if (tabStyle === style) return;
    S.style.cssText = tabStyle = style;
    S.classList.toggle('whole', w > sheetAt(front, k).w - 30);
  }
  /** The pack is back in the grid. */
  function settled() {
    if (!front || opened || rise.x || drift.x) return;
    const b = folders.get(front.key);
    if (b) b.a = 1; // the same one, now drawn
    front = null;
    $('inside').hidden = true;
  }

  // Marks of the chosen cards.
  function plates(): Plate[] {
    const out: Plate[] = [];
    if (open) return out;
    if (hover?.pack) out.push(...ring());
    out.push(...flashing(false));
    for (const c of picked) {
      if (!c.on || X[c.at + 4] <= 0.5) continue;
      const w = X[c.at + 2] / WIDE + 12,
        [x, y, h] = [X[c.at] - w / 2, X[c.at + 1] - w * 0.6, w * 1.2 + 1];
      if (!dark) out.push({ x: x - 1.5, y: y - 1.5, w: w + 3, h: h + 3, ink: brink, round: 13.5 });
      out.push({ x, y, w, h, ink: mark, round: 12 });
    }
    return out;
  }
  /** The line around the card or the pack that was chosen with the keyboard. */
  const byKey = () => (hover && hover === keyed && !open && document.activeElement === stage ? hover : null);
  /** The same line for a moment, around a card that has come back. */
  let flash: { c: Item; until: number } | null = null;
  function flashing(inside: boolean) {
    if (!flash || !!front?.cards.has(flash.c) !== inside || !flash.c.on || flash.c === byKey()) return [];
    return ring(flash.c, clamp((flash.until - performance.now()) / 300, 0, 1));
  }
  function ring(c = byKey(), a = 1): Plate[] {
    if (!c) return [];
    let [x, y, r, b] = [Infinity, Infinity, -Infinity, -Infinity];
    const over = (px: number, py: number, w: number, h: number) => {
      x = Math.min(x, px - w / 2);
      r = Math.max(r, px + w / 2);
      y = Math.min(y, py - h / 2);
      b = Math.max(b, py + h / 2);
    };
    if (c.pack) {
      const s = spots.find(s => s.pack === c.pack);
      if (!s || opened || front) return []; // it is still on its way
      const { sheet, tab } = folderOf(s, wordsOf(c.pack)?.wide, folders.get(c.pack.key)?.x),
        h = sheet.h + tab.h;
      over(sheet.x + sheet.w / 2, tab.y + h / 2, sheet.w, h);
      for (const o of members.get(c.pack) ?? []) {
        if (X[o.at + 4] < 0.3 || o === carried || o === landing) continue;
        const w = X[o.at + 2] / WIDE,
          turn = Math.abs(X[o.at + 3]);
        over(X[o.at], X[o.at + 1], w * (1 + 1.2 * turn), w * (1.2 + turn));
      }
    } else over(X[c.at], X[c.at + 1], X[c.at + 2] / WIDE, (X[c.at + 2] / WIDE) * 1.2);
    const plate = (by: number, ink: number[]): Plate => ({
      x: x - by,
      y: y - by,
      w: r - x + by * 2,
      h: b - y + by * 2,
      ink,
      round: 6 + by,
    });
    const out: Plate[] = [{ ...plate(8.5, [...line, a]), edge: 2.5 }];
    if (picked.has(real(c))) out.push(plate(6, mark));
    return out;
  }
  // Sharp pictures are fetched only for the cards that stand large; the rest use the small ones. They come before the card
  // does: the list ahead is ready, and so is the place where a list that was let go will stop. What only flies past is left out.
  const FAST = 1500;
  const kept = new Set<string>(), // the pictures that are needed now or soon
    seen = new Set<string>(); // of them, the ones on the screen
  let ahead = 1, // which way the list went last
    soon: Item | null = null; // the card that will probably be opened
  const wantSharp = new Map<Item, number>();
  function sharpen(top: Item | null, visible: Item[]) {
    const want = wantSharp,
      left = glide / 3.6;
    want.clear();
    seen.clear();
    // An open or predicted card can be far outside the grid's current window.
    const consider = (c: Item) => {
      const i = c.at,
        size = Math.max(X[i + 2], T[i + 2]);
      if (c.on && T[i + 4] > 0.3 && Math.abs(T[i + 1] - H / 2) < H * 1.5) {
        const own = real(c);
        tiles.ahead(own.picture, own.card);
      }
      if ((!c.on && c !== carried) || T[i + 4] < 0.3 || (size * ratio <= 190 && c !== soon)) return;
      const onSheet = front?.cards.has(c);
      const half = size * 0.6,
        y = Math.abs(X[i + 1] - H / 2) - H / 2 - half, // below 0 it is on the screen
        there = Math.abs((onSheet ? T : X)[i + 1] + left - H / 2) - H / 2 - half,
        own = real(c);
      if (y < 0) seen.add(own.picture);
      let far = c === top || c === soon ? -2 : there <= 0 && onSheet ? -1 : Math.max(0, there);
      if (far > 0 && Math.sign(X[i + 1] - H / 2) !== ahead) far *= 2;
      if (far > H || (pace > FAST && there > 0 && far >= 0)) return;
      want.set(own, Math.min(far, want.get(own) ?? far));
    };
    for (const c of visible) consider(c);
    if (visible !== order) {
      if (top && !visible.includes(top)) consider(top);
      if (soon && soon !== top && !visible.includes(soon)) consider(soon);
    }
    const list = [...want].sort((a, b) => a[1] - b[1]).slice(0, sharps - 2);
    kept.clear();
    for (const [c] of list) kept.add(c.picture);
    for (const [c] of list) {
      const key = c.picture;
      if (c.sharp >= 0 && holders[c.sharp] === key) continue;
      const has = holders.indexOf(key);
      if (has >= 0) {
        c.sharp = has;
        c.clear = 1;
        continue;
      }
      if (loading.has(key) || without.has(key) || loading.size > 5) continue;
      loading.add(key);
      source
        .sharp(c.card)
        .then(im => {
          if (!im) return without.add(key);
          here.push({ c, key, im });
          wake();
        })
        .catch(() => without.add(key))
        .finally(() => {
          // One that is here still waits for its turn.
          if (!here.some(h => h.key === key)) loading.delete(key);
          wake();
        });
    }
  }
  const here: { c: Item; key: string; im: ImageBitmap }[] = [];
  /** Hands the sharp pictures to the graphics card one a frame: several at once are a pause. */
  function bring() {
    const h = here.shift();
    if (!h) return false;
    if (h.c.picture === h.key && kept.has(h.key)) hold(h.c, h.im);
    h.im.close();
    loading.delete(h.key);
    return true;
  }
  function hold(c: Item, picture: TexImageSource) {
    let at = holders.indexOf(c.picture);
    if (at < 0) at = holders.indexOf(null);
    if (at < 0) at = holders.findIndex(h => h && !kept.has(h));
    if (at < 0) return;
    paint.sharp(at, picture);
    holders[at] = c.picture;
    c.sharp = at;
    c.clear = seen.has(c.picture) ? 0 : 1;
  }

  // ---------- names of the packs ----------
  // The words of the tabs as pictures: made for the packs that can be seen, in the size in which they are seen.
  const written = new Map<string, { layer: number; words: string; wide: number }>(),
    wordsOf = (p: Pack) => written.get(p.key),
    sizeOf = (cw: number) => clamp(cw * 0.07, 12.5, 16), // of the letters
    edgeOf = (cw: number) => clamp(cw * 0.06, 9, 14), // beside them
    HEAD = 0.95; // of a pin, in sizes of the letters
  const widths = new Map<string, number>();
  document.fonts?.addEventListener('loadingdone', () => widths.clear());
  function measure(text: string) {
    if (text.length > 256) return pen.measureText(text).width;
    const key = pen.font + '\n' + text;
    let width = widths.get(key);
    if (width === undefined) {
      width = pen.measureText(text).width;
      if (widths.size >= 512) widths.clear();
      widths.set(key, width);
    }
    return width;
  }
  function write(p: Pack, cw: number): boolean {
    const words = `${p.name}|${p.list.length}|${Math.round(cw / 4)}|${family}|${!!p.own?.pinned}`,
      was = written.get(p.key);
    if (was?.words === words) return false;
    let layer = was?.layer ?? written.size;
    if (layer >= MOST_WORDS) {
      const far = [...written].find(([k]) => !spots.some(s => s.pack.key === k && s.y > -s.w && s.y < H + s.w));
      if (!far) return false;
      layer = far[1].layer;
      written.delete(far[0]);
    }
    const [PW, PH] = WORDS,
      x = pen,
      w = FOLDER.wide * 2 * cw,
      h = tall(cw) * cw,
      size = sizeOf(cw),
      edge = edgeOf(cw),
      gap = size * 0.55;
    x.canvas.width = PW;
    x.canvas.height = PH;
    x.fillStyle = '#000';
    x.fillRect(0, 0, PW, PH);
    x.scale(PW / w, PH / h);
    x.textBaseline = 'middle';
    x.font = `500 ${size}px ${family}`;
    const number = String(p.list.length),
      after = gap + measure(number) + (p.own?.pinned ? gap + size * HEAD : 0) + edge;
    // A long name gets smaller letters before it is cut.
    x.font = `600 ${size}px ${family}`;
    const room = w - edge - after,
      own = size * clamp(room / (measure(p.name) + 1), 0.86, 1);
    x.font = `600 ${own}px ${family}`;
    let name = p.name;
    if (measure(name) > room) {
      while (name && measure(`${name}…`) > room) name = name.slice(0, -1).trimEnd();
      name += '…';
    }
    const long = measure(name);
    x.fillStyle = '#fff';
    x.fillText(name, edge, h * 0.54);
    x.font = `500 ${size}px ${family}`;
    x.fillStyle = '#c4c4c4';
    x.fillText(number, edge + long + gap, h * 0.54);
    paint.words(layer, x.canvas);
    written.set(p.key, { layer, words, wide: Math.min(edge + long + after, w) / cw });
    return true;
  }
  function names() {
    // Those that can be seen, and one of the next ones, so that scrolling finds them ready.
    let ahead = 1;
    for (const s of spots) {
      const off = Math.max(-s.w - s.y, s.y - H - s.w);
      if (off < 0) write(s.pack, s.w * PACKED);
      else if (ahead && off < H) ahead -= +write(s.pack, s.w * PACKED);
    }
  }
  const packLine = (p: Pack) => `${p.name}, ${count(p.list.length)}${p.own?.pinned ? ', pinned' : ''}`,
    cardLine = ({ card: c }: Item) => `${titleFor(c)}, ${c.home}${c.pinned ? ', pinned' : ''}`;
  let told: string[] = [];
  /** What is on the screen, for those who listen to the page: the cards have no captions. */
  function tellAll() {
    const inside = openPack(),
      { packs, loose, pinned } = searching() ? { packs: [], loose: found(), pinned: [0, 0] } : sorted(),
      [p, l] = pinned,
      // In the order in which they stand.
      list = inside
        ? inside.list.map(cardLine)
        : [
            ...packs.slice(0, p).map(packLine),
            ...loose.slice(0, l).map(cardLine),
            ...packs.slice(p).map(packLine),
            ...loose.slice(l).map(cardLine),
          ];
    const names = $('names');
    let start = 0;
    while (start < list.length && told[start] === list[start]) start++;
    if (start === list.length && start === told.length) return;
    let end = 0;
    while (
      end < Math.min(list.length, told.length) - start &&
      list[list.length - 1 - end] === told[told.length - 1 - end]
    )
      end++;
    const anchor = names.childNodes[told.length - end] ?? null;
    const fragment = document.createDocumentFragment();
    for (let i = start; i < list.length - end; i++) fragment.append(el('li', { textContent: list[i] }));
    if (!start && !end) names.replaceChildren(fragment);
    else {
      const range = document.createRange();
      range.setStart(names, start);
      range.setEnd(names, told.length - end);
      range.deleteContents();
      names.insertBefore(fragment, anchor);
    }
    told = list;
  }
  /** The field is as wide as the name in it. */
  function fitName() {
    const f = $<HTMLInputElement>('packname'),
      x = pen;
    x.save();
    x.resetTransform();
    x.font = `600 ${getComputedStyle(f).fontSize} ${family}`; // a phone may make it larger
    // In letters, not points: the letters of the tab grow as it opens.
    const size = Number.parseFloat(getComputedStyle(f).fontSize) || 17;
    f.style.width = `calc(${(Math.max(30, measure(f.value)) / size + 0.15).toFixed(3)}em + 16px)`;
    x.restore();
    const S = $('inside');
    S.hidden = false;
    S.style.cssText = `${S.style.cssText};width:max-content;--k:1;--size:17px;--pad:18px`;
    tabWide = Math.ceil(S.getBoundingClientRect().width);
    S.style.cssText = tabStyle;
    wake();
  }
  function cover(inside: boolean) {
    document.body.classList.toggle('open', !!open);
    // What cannot be seen cannot be reached with the keyboard either.
    $('inside').inert = !inside || !!open;
    stage.inert = $('foot-bar').inert = !!open;
    // This list contains only text. Inheriting inert would restyle every row.
    $('names').ariaHidden = open ? 'true' : null;
  }
  // Everything around the cards that depends on what is shown.
  function controls() {
    const p = openPack(),
      name = $<HTMLInputElement>('packname');
    cover(!!p);
    document.body.classList.toggle('inside', !!p);
    $('bar').inert = !!p;
    if (!p?.own) $('ungroup').hidden = true;
    $('clear').tabIndex = query ? 0 : -1; // without words it goes away together with the focus of the field
    if (p) {
      if (document.activeElement !== name) name.value = p.name;
      name.readOnly = !p.own;
      const [number, word] = count(p.list.length).split(' ');
      $('packcount').replaceChildren(number, el('i', { textContent: word }));
      $('inside').classList.toggle('own', !!p.own);
      $('disband').hidden = $('pinpack').hidden = !p.own;
      const pin = $('pinpack');
      pin.classList.toggle('in', !!p.own?.pinned);
      $('inside').classList.toggle('pinned', !!p.own?.pinned);
      pin.title = p.own?.pinned ? 'Unpin' : 'Pin';
      pin.setAttribute('aria-label', `${pin.title} this pack`);
      fitName();
    }
    $('found').textContent = searching() ? String(found().length) : '';
    for (const b of $('tabs').querySelectorAll('button'))
      b.setAttribute('aria-pressed', String(b.dataset.id === axis && !searching()));
    if (!searching()) slide();
    const out = !!p?.own && !!drag?.held;
    $('out').hidden = !out;
    $('chosen').hidden = !picked.size || out;
    chose(picked.size);
    if (picked.size) $('pinchosen').textContent = allPinned() ? 'Unpin' : 'Pin';
    $('bar').hidden = !!picked.size || out;
    seek();
    document.body.classList.toggle('none', !items.length);
    $('empty').textContent = !items.length
      ? 'Your cards will appear here. Click the extension icon on any site to make one.'
      : searching() && !found().length
        ? 'Nothing found'
        : p && !p.list.length
          ? 'This pack is empty'
          : '';
  }
  /** How many cards are chosen: the number rolls up as it grows and down as it gets smaller. */
  let chosen = 0;
  function chose(n: number) {
    if (n === chosen) return;
    const [number, rest] = Array.from($('chosencount').children) as HTMLElement[],
      was = number.lastChild,
      way = n > chosen ? 1 : -1,
      roll = !!chosen && !!n && !!was && !still();
    chosen = n;
    if (!n) return; // it fades away with the last number in it
    const [digits, word] = count(n).split(' '),
      next = el('span', { textContent: digits });
    rest.textContent = ` ${word} selected`;
    if (!roll) return number.replaceChildren(next);
    // The last number may still be on its way in: it leaves from where it is.
    const { opacity, transform } = getComputedStyle(was as HTMLElement);
    number.append(next);
    const move = { duration: 180, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' };
    next.animate([{ opacity: 0, transform: `translateY(${way * 60}%)` }, {}], move);
    (was as HTMLElement).animate(
      [
        { opacity, transform },
        { opacity: 0, transform: `translateY(${way * -60}%)` },
      ],
      move,
    ).onfinish = () => (was as HTMLElement).remove();
  }
  /** No motion: it was asked for with the keyboard, or the person wants less of it. */
  const still = () => byKeys() || calm.matches;
  /** The field of the search opens in the place of everything else in the bar. */
  const seek = () => {
    const q = $('q');
    $('bar').classList.toggle('seek', searching() || document.activeElement === q);
  };
  const changed = () => {
    label.hide();
    controls();
    shift();
    plan();
    tellAll();
  };

  // ---------- the title of the card under the pointer ----------
  const label = createLabel<Item>({
    $,
    free: c =>
      c.on &&
      !c.pack &&
      !c.under &&
      !drag &&
      !open &&
      !glide &&
      ['packs', 'files'].every(id => $(id).hidden) &&
      !document.querySelector('.rename'),
    words: ({ card }) => ({ title: titleFor(card), site: card.home }),
    // Under the card as large as it is under the pointer, also when that has left: else the title would jump as it fades.
    at: ({ at }) => ({ x: X[at], y: X[at + 1], w: (B[at + 2] * GROWN) / WIDE }),
    room() {
      const { x, w } = box(),
        bar = !$('chosen').hidden ? $('chosen') : opened ? null : $('bar');
      return { left: x, right: x + w, bottom: H, bar: bar?.getBoundingClientRect() ?? null };
    },
  });
  window.addEventListener('blur', label.hide);
  stage.addEventListener('blur', label.hide);

  // ---------- pointer ----------
  const hit = (x: number, y: number) =>
    hitTest(x, y, { order: aroundView(), hover, drag, T, B, minZ: opened ? ABOVE : -Infinity });
  const topOf = (p: Pack) => crowns.get(p.key) ?? null;
  const onSheet = (x: number, y: number) => {
    const s = front?.to.sheet;
    return !!s && x > s.x && x < s.x + s.w && y > s.y && y < s.y + s.h;
  };
  const spotAt = (x: number, y: number) =>
    openPack()
      ? undefined
      : spots.find(
          s => Math.abs(x - s.x) < s.w * 0.5 && y > s.y - s.w * 0.62 - tall(s.w * PACKED) * s.w && y < s.y + s.w * 0.64,
        );
  /** `moved`: the pointer did, so what was chosen with the keyboard is let go. */
  function look(moved = false) {
    if (drag || open) return label.hide();
    if (moved) keyed = null;
    else if (keyed && keyed === hover) return;
    let c = pointer.in && !glide && !pointer.touch ? hit(pointer.x, pointer.y) : null;
    if (!c && pointer.in && !glide && !pointer.touch)
      c = crowns.get(spotAt(pointer.x, pointer.y)?.pack.key ?? '') ?? null; // on its folder
    stage.style.cursor = c || (pointer.in && spotAt(pointer.x, pointer.y)) ? 'pointer' : '';
    // A pack is one thing, whichever of its cards is under the pointer.
    if (c?.pack) c = topOf(c.pack);
    if (c !== hover) {
      // A loose card changes size immediately. The next thumb pass handles
      // both the previous and the new folder, including a move to empty space.
      if (hover && !hover.pack) restoreTarget(hover);
      hover = c;
      if (c && !c.pack) activate(c);
      influence();
      expect(c && !c.pack ? c : null, 70);
      wake();
    } else if (c) wake();
    label.look(c);
  }
  // The card that will probably be opened next is prepared while the pointer rests on it or the finger is still down.
  let expecting: ReturnType<typeof setTimeout> | undefined;
  function expect(c: Item | null, ms: number) {
    clearTimeout(expecting);
    soon = c;
    if (c)
      expecting = setTimeout(() => {
        if (!open && !glide && !drag?.on) face.expect(real(c).card);
      }, ms);
  }
  const trail = pointerTrail();
  let holding: ReturnType<typeof setTimeout> | undefined,
    caught = false;
  function lift(d: Drag) {
    const c = d.what as Item,
      rest = picked.has(c) ? [...picked].filter(p => p !== c) : [],
      w = X[c.at + 2] / WIDE;
    d.on = true;
    d.held = [c, ...rest];
    d.members = new Set(d.held);
    d.w = Math.min(w, 130);
    d.dx = (X[c.at] - d.x0) / w;
    d.dy = (X[c.at + 1] - d.y0) / w;
    hover = null;
    stage.style.cursor = 'grabbing';
    document.body.classList.add('lifting');
    changed();
    say(rest.length ? `Holding ${count(rest.length + 1)}` : `Holding ${titleFor(c.card)}`);
  }
  // What the cards in the hand would go to if they were let go now.
  function aimAt(x: number, y: number): Drag['aim'] {
    if (openPack()) {
      const r = $('out').getBoundingClientRect();
      if ($('out').hidden) return null;
      return !onSheet(x, y) || (y > r.top - 20 && Math.abs(x - r.left - r.width / 2) < r.width / 2 + 30) ? 'out' : null;
    }
    const s = spotAt(x, y);
    if (s) return s.pack.own ? s.pack : null;
    if (axis !== 'all' || searching()) return null;
    const c = hit(x, y);
    return c && !c.pack ? c : null;
  }
  stage.addEventListener('pointerdown', e => {
    if (e.button || !e.isPrimary || open) return;
    label.hide();
    (document.activeElement as HTMLElement | null)?.blur?.();
    home();
    keyed = null;
    shut();
    stage.setPointerCapture(e.pointerId);
    Object.assign(pointer, { x: e.clientX, y: e.clientY, in: true, touch: e.pointerType === 'touch' });
    caught = !!glide;
    glide = 0;
    const what = hit(e.clientX, e.clientY),
      d: Drag = {
        x: e.clientX,
        y: e.clientY,
        x0: e.clientX,
        y0: e.clientY,
        on: false,
        what: what && !what.pack ? what : null,
        touch: e.pointerType !== 'mouse',
        keys: e.shiftKey || e.metaKey || e.ctrlKey,
        held: null,
        dx: 0,
        dy: 0,
        w: 0,
        aim: null,
      };
    drag = d;
    trail.start(e);
    clearTimeout(holding);
    if (d.touch) expect(d.what, 40);
    if (d.touch && d.what)
      holding = setTimeout(() => {
        if (drag === d && !d.on) lift(d);
      }, 340);
  });
  stage.addEventListener('pointermove', e => {
    if (!e.isPrimary) return;
    const moved = e.clientX !== pointer.x || e.clientY !== pointer.y;
    Object.assign(pointer, { x: e.clientX, y: e.clientY, in: true, touch: e.pointerType === 'touch' });
    const d = drag;
    if (!d) return look(moved);
    if (!d.on) {
      if (Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < (d.touch ? 8 : 4)) return;
      clearTimeout(holding);
      expect(null, 0);
      if (d.what && !d.touch) lift(d);
      d.on = true;
      d.y = e.clientY;
    }
    const dy = e.clientY - d.y;
    d.x = e.clientX;
    d.y = e.clientY;
    trail.add(e);
    if (!d.held) {
      hover = null;
      return pan(dy);
    }
    const aim = aimAt(e.clientX, e.clientY);
    if (aim !== d.aim) {
      d.aim = aim;
      $('out').classList.toggle('aim', aim === 'out');
      plan();
    }
    influence();
    wake();
  });
  /** Nothing is carried any more. */
  function unlift() {
    document.body.classList.remove('lifting');
    $('out').classList.remove('aim');
  }
  function release(e: PointerEvent) {
    clearTimeout(holding);
    const d = drag;
    if (!d || !e.isPrimary) return;
    drag = null;
    unlift();
    stage.style.cursor = '';
    const done = e.type === 'pointerup';
    if (d.held) {
      drop(d.held.map(real), done ? d.aim : null);
    } else if (d.on) {
      if (done) glide = trail.speed(e);
    } else if (done && !caught) tap(d);
    if (d.touch) {
      pointer.in = false;
      hover = null;
    }
    look();
    wake();
  }
  stage.addEventListener('pointerup', release);
  stage.addEventListener('pointercancel', release);
  stage.addEventListener('pointerleave', () => {
    pointer.in = false;
    look();
  });
  /** The page of a card in a new tab, without opening the card. The browser decides by the keys whether the tab comes to the front. */
  function follow(c: Item) {
    const a = document.createElement('a');
    Object.assign(a, { href: c.card.page, target: '_blank', rel: 'noopener' });
    a.dispatchEvent(new MouseEvent('click', { ctrlKey: !mac, metaKey: mac }));
  }
  // The middle button opens a link everywhere else, so it does here.
  stage.addEventListener('mousedown', e => {
    if (e.button === 1) e.preventDefault();
  });
  stage.addEventListener('auxclick', e => {
    const c = e.button === 1 && !open ? hit(e.clientX, e.clientY) : null;
    if (c && !c.pack) follow(real(c));
  });
  function tap(d: Drag) {
    if (d.what) {
      const c = real(d.what);
      if (!d.keys) return show(c);
      if (!picked.delete(c)) picked.add(c);
      return changed();
    }
    const s = spotAt(d.x, d.y);
    if (s) enter(s.pack);
    else if (picked.size) unpick();
    else if (openPack() && !onSheet(d.x, d.y)) leave();
  }
  let settle: ReturnType<typeof setTimeout> | undefined,
    turned = 0, // when the wheel last turned
    force = 0,
    calmed = true; // no longer the turn that began before a pack was opened or closed
  stage.addEventListener(
    'wheel',
    e => {
      e.preventDefault();
      // A touchpad goes on for a while after the fingers have left it. What was meant for the pack must not move the grid.
      const pause_ = e.timeStamp - turned,
        push = Math.abs(e.deltaY);
      if (pause_ > 140 || push > force * 1.6 + 6) calmed = true;
      turned = e.timeStamp;
      force = push;
      if (open || drag || !calmed) return;
      document.querySelector<HTMLElement>('.rename')?.blur(); // it does not move with the cards
      label.scrolled();
      glide = 0;
      if (hover) hover = null;
      const k = scroller(),
        to = (scroll[k] ?? 0) + e.deltaY * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? H : 1);
      scrollTo(clamp(to, 0, limit[k] ?? 0));
      clearTimeout(settle);
      settle = setTimeout(look, 120);
    },
    { passive: false },
  );

  // ---------- moving about ----------
  /** The person is using the keyboard. */
  const byKeys = () => document.body.hasAttribute('data-keys');
  let ours = false; // the focus is given here, not by Tab
  /** The focus goes back to the cards; with the keyboard, to this one. */
  function home(to: Item | null = null, aloud = false) {
    ours = true;
    stage.focus({ preventScroll: true });
    ours = false;
    if (to && byKeys()) point(to, aloud);
  }
  stage.addEventListener('focus', () => {
    if (ours || open || !(byKeys() || stage.matches(':focus-visible'))) return;
    const to = keyed && keyed === hover ? keyed : start();
    if (to) point(to);
  });
  /** The cards and packs that the arrow keys can reach. */
  const reachable = () => order.filter(c => c.on && !c.under && B[c.at + 4] > 0.5 && (!opened || c.z >= ABOVE));
  /** Where the keyboard begins: where it was, if that can be seen, otherwise at the first card that can. */
  function start(): Item | null {
    const all = reachable(),
      seen = all.filter(c => B[c.at + 1] > 0 && B[c.at + 1] < H),
      pool = seen.length ? seen : all;
    if (place && pool.includes(place)) return place;
    return pool.reduce<Item | null>(
      (a, c) => (!a || B[c.at + 1] + B[c.at] / 9 < B[a.at + 1] + B[a.at] / 9 ? c : a),
      null,
    );
  }
  /** Chooses a card or a pack for the keyboard and brings it into view. */
  function point(c: Item, aloud = true) {
    const top = c.pack ? topOf(c.pack) : c,
      to = top?.on ? top : start();
    if (!to) return;
    if (hover && !hover.pack) restoreTarget(hover);
    hover = keyed = place = to;
    if (aloud) say(to.pack ? packLine(to.pack) : cardLine(to));
    if (!into(to)) {
      if (!to.pack) activate(to);
      influence();
      wake();
    }
    label.name(to);
  }
  /** Scrolls the list so that this card can be seen. */
  function into(to: Item) {
    const b = box(),
      half = (B[to.at + 2] / WIDE) * 0.6 + 50,
      y = B[to.at + 1],
      up = to.pack ? 34 : 0, // its tab
      off = y - half - up < b.y ? y - half - up - b.y : y + half > H - 86 ? y + half - H + 86 : 0,
      k = scroller();
    const was = scroll[k] ?? 0,
      next = clamp(was + off, 0, limit[k] ?? 0);
    if (!off || was === next) return false;
    directly(() => {
      scroll[k] = next;
    });
    return true;
  }
  /** The cards of the list that is shown now, or of the pack where this one lies. */
  function lineup(c?: Item): Item[] {
    if (searching()) return found();
    const inside = openPack();
    if (inside) return inside.list;
    const { packs, loose } = sorted();
    return (c && !loose.includes(c) && packs.find(p => p.list.includes(c))?.list) || loose;
  }
  function enter(p: Pack) {
    // Another pack is open or on its way back: its sheet becomes the sheet of this one, from where it is.
    const k = rise.x,
      was =
        front && front.key !== p.key && k ? { sheet: sheetAt(front, k), tab: tabAt(front, k), ink: leafInk(k) } : null;
    // Its cards go back into the grid, which has stepped back behind the sheet. Those that are in both packs stay above it.
    if (front && was)
      for (const c of front.cards) {
        if (c === carried || p.list.includes(c)) continue;
        const near = 1 - 0.05 * k;
        X[c.at] = W / 2 + (X[c.at] - W / 2) / near;
        X[c.at + 1] = H / 2 + (X[c.at + 1] - H / 2) / near;
        X[c.at + 2] /= near;
      }
    opened = p.key;
    scroll[p.key] = 0;
    hover = null;
    glide = 0;
    calmed = false;
    picked.clear();
    move();
    changed();
    if (was && front) {
      slip = null;
      const less = (a: Box, b: Box): Box => ({ x: a.x - b.x, y: a.y - b.y, w: a.w - b.w, h: a.h - b.h }),
        ink = leafInk(k);
      slip = {
        sheet: less(was.sheet, sheetAt(front, k)),
        tab: less(was.tab, tabAt(front, k)),
        ink: was.ink.map((v, i) => v - ink[i]),
      };
      drift.x = 1;
      drift.v = 0;
    }
    home(p.list[0]);
    say(`${p.name}, ${count(p.list.length)}`);
  }
  function closePack() {
    if (front && rise.x > 0.98) {
      // Only what is seen goes back, not the cards and the sheet far above and below.
      const { sheet, tab } = front.to,
        top = Math.max(sheet.y, -30);
      front.to = { tab, sheet: { ...sheet, y: top, h: Math.min(sheet.y + sheet.h, H + 40) - top } };
      for (const c of front.cards) X[c.at + 1] = clamp(X[c.at + 1], -X[c.at + 2] * 0.7, H + X[c.at + 2] * 0.7);
    }
    opened = null;
  }
  function leave() {
    const key = opened;
    (document.activeElement as HTMLElement | null)?.blur?.();
    closePack();
    hover = null;
    glide = 0;
    calmed = false;
    picked.clear();
    move();
    changed();
    const pack = spots.find(s => s.pack.key === key)?.pack;
    home((pack && topOf(pack)) ?? start());
  }
  function go(a: Axis) {
    find('');
    if (opened) closePack();
    axis = a;
    scroll[a] ??= 0;
    hover = null;
    move();
    changed();
  }
  function find(text: string) {
    if (text === query) return;
    matches = null;
    query = text;
    if ($<HTMLInputElement>('q').value !== text) $<HTMLInputElement>('q').value = text;
    opened = null;
    hover = null;
    walked = false;
    glide = 0;
    scroll.find = 0;
    move(300);
    changed();
    if (searching()) say(`${count(found().length)} found`);
  }
  const unpick = () => {
    const at = $('chosen').contains(document.activeElement);
    picked.clear();
    changed();
    if (at) home(start());
  };
  for (const [id, text] of TABS) {
    if (id === 'topic' && !source.topics) continue;
    const b = el('button', { type: 'button', textContent: text, onclick: () => go(id) });
    b.dataset.id = id;
    $('tabs').append(b);
  }
  // The mark of the view that is on: a second row of the same words, uncovered only there, see hub.css. It slides to the
  // view that was pressed, and only once it is chosen.
  const on = el('div', { id: 'on' }),
    views = Array.from($('tabs').querySelectorAll('button'));
  on.setAttribute('aria-hidden', 'true');
  on.append(...views.map(b => el('span', { textContent: b.textContent })));
  $('tabs').append(on);
  function slide() {
    const at = views.findIndex(b => b.dataset.id === axis),
      wide = views.map(b => Number.parseFloat(getComputedStyle(b).width) || 0),
      sum = (list: number[]) => list.reduce((a, w) => a + w, 0);
    wide.forEach((w, i) => {
      (on.children[i] as HTMLElement).style.width = `${w}px`;
    });
    on.style.setProperty('--left', `${sum(wide.slice(0, at))}px`);
    on.style.setProperty('--right', `${sum(wide.slice(at + 1))}px`);
  }
  /** Makes the words of a bar fit into it: a phone may show all letters larger than the style sheet says. */
  function fit(bar: HTMLElement, row: HTMLElement, spare = 4) {
    const buttons = Array.from(row.querySelectorAll('button')).filter(b => b.offsetWidth),
      wide = () => row.scrollWidth;
    bar.style.removeProperty('--less');
    bar.style.removeProperty('--fit');
    const over = () => row.scrollWidth - row.clientWidth;
    if (!buttons.length || over() < 1) return;
    bar.style.setProperty('--less', `${Math.min(spare, Math.ceil((over() / buttons.length / 2) * 4) / 4)}px`);
    for (let k = 1; over() >= 1 && k > 0.6; ) {
      k = Math.max(0.6, k * Math.min(0.99, 1 - over() / wide()));
      bar.style.setProperty('--fit', k.toFixed(3));
    }
  }
  const fits = () => {
    fit($('bar'), $('tabs'));
    fit($('chosen'), $('chosen'), 1);
    slide();
  };
  // The buttons too: larger letters or another font change them and not the row.
  const row = new ResizeObserver(fits);
  for (const b of [$('foot-bar'), $('tabs'), $('chosencount'), $('pinchosen'), ...views]) row.observe(b);
  $('fold').onclick = leave;
  $('unpick').onclick = unpick;
  $('discard').onclick = () => remove([...picked]);
  $('pinchosen').onclick = () => {
    const [to] = picked,
      at = $('chosen').contains(document.activeElement);
    pin([...picked], !allPinned());
    if (at) home(to);
  };
  $('pinpack').onclick = () => {
    const g = openPack()?.own;
    if (!g) return;
    Object.assign(g, pinOf(g, !g.pinned));
    keep(source.putGroup(g));
    regroup();
    changed();
    say(`“${g.name}” ${g.pinned ? 'pinned' : 'unpinned'}`);
  };
  $('bundle').onclick = e => choose([...picked], e.currentTarget as HTMLElement);
  const q = $<HTMLInputElement>('q');
  q.oninput = () => find(q.value);
  q.onfocus = () => {
    shut();
    seek();
  };
  q.onblur = seek;
  q.onkeydown = e => {
    if (e.key !== 'Enter' || e.isComposing) return;
    e.stopPropagation(); // it is not meant for the card that gets the focus
    if (finger.matches) return q.blur(); // the keyboard of a phone goes away, the results stay
    walked = false;
    home(start(), true);
  };
  // A press on the icon, the count or the cross leaves the focus in the field: without words, losing it would close the
  // search under the pointer, and the icon would open it again on release.
  $('find').onmousedown = e => {
    if (e.target !== q) e.preventDefault();
  };
  $('clear').onclick = e => {
    e.preventDefault(); // it lies in the label of the field
    find('');
    q.blur();
    seek();
    home(start());
  };

  // ---------- packs made by hand ----------
  const newId = () => crypto.randomUUID();
  function drop(list: Item[], aim: Drag['aim']) {
    const p = openPack();
    if (aim === 'out' && p?.own) takeOut(list, p.own);
    else if (isItem(aim)) pack([...list, real(aim)], aim);
    else if (aim && aim !== 'out' && aim.own) {
      welcome(aim.key, list, 260);
      putIn(list, aim.own);
    } else changed();
  }
  /** For people who listen to the page. */
  const what = (list: Item[]) => (list.length === 1 ? quoted(list[0].card) : count(list.length));
  function setGroups(list: Item[], fn: (ids: string[]) => string[], persist = true) {
    for (const c of list) c.card.groups = fn(c.card.groups);
    if (persist) keep(source.regroup(list.map(c => c.card)));
    picked.clear();
    regroup();
    move(300);
    changed();
    face.refresh();
  }
  const allPinned = () => [...picked].every(c => c.card.pinned);
  function pin(list: Item[], on: boolean) {
    const now = list.filter(c => !!c.card.pinned !== on);
    // One after another, so that they stand in the order in which they were chosen.
    now.forEach((c, i) => {
      const next = pinOf(c.card, on);
      Object.assign(c.card, next, { pinnedAt: next.pinnedAt + i });
    });
    keep(source.pin(now.map(c => c.card)));
    picked.clear();
    regroup();
    move();
    changed();
    face.refresh();
    say(`${what(now)} ${on ? 'pinned' : 'unpinned'}`);
  }
  /** A card is in one pack: out of another one it moves. */
  function putIn(list: Item[], g: Group) {
    const fresh = list.filter(c => !c.card.groups.includes(g.id));
    setGroups(fresh, () => [g.id]);
    say(fresh.length ? `${what(fresh)} added to “${g.name}”` : `Already in “${g.name}”`);
  }
  function takeOut(list: Item[], g: Group) {
    const was = list.filter(c => c.card.groups.includes(g.id));
    if (!was.length) return;
    setGroups(was, ids => ids.filter(i => i !== g.id));
    say(`${what(was)} taken out of “${g.name}”`);
  }
  /** A new pack of these cards; the person names it at once. */
  function pack(list: Item[], onto?: Item) {
    let name = 'New pack';
    for (let n = 2; groups.some(g => g.name === name); n++) name = `New pack ${n}`;
    const g: Group = { id: newId(), name, made: Date.now() };
    groups.unshift(g);
    keep(source.putGroup(g));
    setGroups(list, () => [g.id]);
    say(`${what(list)} put into “${name}”`);
    if (open) return;
    scroll.all = 0;
    if (!onto || calm.matches) {
      // It lies among all cards: made in an opened pack, in the search or in another view, it is shown there.
      const away = !!front;
      if (axis !== 'all' || opened || searching()) go('all');
      else changed();
      if (!away || still()) return rename(g);
      setTimeout(() => {
        if (waits()) rename(g);
      }, 420);
      return;
    }
    // The folder that came up around the card below closes around the new pack, then it gets its name.
    const key = `own ${g.id}`,
      was = folders.get(`card ${onto.id}`);
    if (was) folders.set(key, was);
    folders.delete(`card ${onto.id}`);
    welcome(
      key,
      list.filter(c => c !== real(onto)),
      320,
    );
    changed();
    setTimeout(() => {
      if (waits()) rename(g);
    }, 640);
  }
  /** The person has not gone on to something else while the cards were still on their way. */
  const waits = () =>
    !open &&
    !drag &&
    !opened &&
    axis === 'all' &&
    !searching() &&
    [stage, document.body].includes(document.activeElement as HTMLElement);
  function rename(g: Group) {
    const find = () => spots.find(s => s.pack.own === g),
      top = find() && crowns.get(`own ${g.id}`);
    if (top) into(top); // it may stand below what is pinned
    const s = find();
    if (!s) return;
    const i = el('input', {
      type: 'text',
      value: g.name,
      maxLength: 40,
      autocomplete: 'off',
      spellcheck: false,
      className: 'rename',
    });
    i.setAttribute('aria-label', 'Pack name');
    const b = folderOf(s).tab;
    i.style.cssText = `transform:translate(${b.x}px,${b.y}px);width:${b.w}px;height:${b.h}px;${dye(inkOf(g))}`;
    i.onblur = () => {
      i.remove();
      call(g, i.value);
    };
    i.onkeydown = e => {
      e.stopPropagation();
      if (e.key === 'Escape') i.value = g.name;
      if (e.key !== 'Enter' && e.key !== 'Escape') return;
      i.blur();
      const p = spots.find(s => s.pack.own === g)?.pack;
      home(p && topOf(p));
    };
    $('names').after(i);
    i.focus();
    i.select();
  }
  function call(g: Group, text: string) {
    const name = text.trim(),
      now = groups.find(o => o.id === g.id); // the list may have been read anew
    if (now && name && name !== now.name) {
      g.name = now.name = name;
      keep(source.putGroup(now));
      regroup();
    }
    changed();
  }
  /** The pack is gone, its cards stay. */
  function disband(g: Group) {
    const at = groups.findIndex(o => o.id === g.id);
    if (at < 0) return;
    groups.splice(at, 1);
    setGroups(
      items.filter(c => c.card.groups.includes(g.id)),
      ids => ids.filter(i => i !== g.id),
      false,
    );
    keep(source.removeGroup(g));
    home(start());
    say(`“${g.name}” ungrouped. Its cards are still here`);
  }
  const packname = $<HTMLInputElement>('packname');
  packname.oninput = fitName;
  packname.onblur = () => {
    const g = openPack()?.own;
    if (g) call(g, packname.value);
  };
  packname.onkeydown = e => {
    e.stopPropagation();
    if (e.key === 'Escape') packname.value = openPack()?.name ?? '';
    if (e.key !== 'Enter' && e.key !== 'Escape') return;
    packname.blur();
    home(start());
  };
  // It can't be taken back, so it asks once more, right under its button.
  $('disband').onclick = () => {
    const from = $('disband'),
      pop = $('ungroup'),
      again = !pop.hidden;
    shut();
    if (again || !openPack()?.own) return;
    pop.hidden = false;
    pop.style.top = `${across(pop, from, '-10px').bottom + 10}px`;
    asker = from;
    $('ungroupno').focus({ preventScroll: true });
  };
  $('ungroupno').onclick = () => {
    shut();
    answer();
  };
  $('ungroupyes').onclick = () => {
    shut();
    const g = openPack()?.own;
    if (g) disband(g);
  };
  // Its button moves with the list.
  window.addEventListener('wheel', () => $('ungroup').hidden || shut(), { passive: true });
  /** A small list beside `from`: which packs hold these cards. */
  let asker: HTMLElement | null = null; // the button that has opened it
  /** The list is gone, the focus goes back to where it came from. */
  function answer() {
    const from = asker;
    asker = null;
    if (document.querySelector('.rename')) return; // the new pack is being named
    if (byKeys() && from?.isConnected && !from.closest('[hidden]')) from.focus({ preventScroll: true });
    else if (open) $('room').focus({ preventScroll: true });
    else home(start());
  }
  function choose(list: Item[], from: HTMLElement) {
    const P = $('packs'),
      again = !P.hidden;
    shut();
    if (again) return;
    asker = from;
    P.replaceChildren(
      ...groups.map(g => {
        const all = list.every(c => c.card.groups.includes(g.id)),
          b = el('button', {
            type: 'button',
            textContent: g.name,
            onclick: () => {
              shut();
              if (all) takeOut(list, g);
              else putIn(list, g);
              answer();
            },
          });
        b.setAttribute('role', 'menuitemcheckbox');
        b.setAttribute('aria-checked', String(all));
        return b;
      }),
      el('button', {
        type: 'button',
        className: 'fresh',
        textContent: 'New pack',
        onclick: () => {
          shut();
          pack(list);
          answer();
        },
      }),
    );
    P.hidden = false;
    const r = from.getBoundingClientRect(),
      w = P.offsetWidth,
      h = P.offsetHeight;
    P.style.left = `${clamp(r.left, 10, innerWidth - w - 10)}px`;
    P.style.top = `${r.top - h - 8 > 10 ? r.top - h - 8 : clamp(r.bottom + 8, 10, innerHeight - h - 10)}px`;
    (P.firstElementChild as HTMLElement).focus({ preventScroll: true });
  }

  // ---------- one card ----------
  const face = createOpened({
    $,
    favicon,
    groups: ownOf,
    // Its design was changed in the menu.
    save(card, entry, portrait) {
      Object.assign(card, entry, { portrait, changed: Date.now() });
      invalidate(card);
      keep(source.save(card, entry, portrait));
    },
    rename(card) {
      invalidate(card);
      keep(source.rename(card));
      tellAll();
    },
    note(card) {
      invalidate(card);
      keep(source.note(card));
    },
    redrawn(card, picture) {
      const c = byCard.get(card);
      if (!c) return;
      keep(source.redrawn(card, picture));
      c.picture = source.picture(card);
      without.delete(c.picture);
      tiles.replace(c.picture, picture);
      hold(c, picture);
      c.clear = 1;
      wake();
    },
    bundle: (card, from) => {
      const c = byCard.get(card);
      if (c) choose([c], from);
    },
    pin(card) {
      const c = byCard.get(card);
      if (c) pin([c], !card.pinned);
    },
    remove: card => remove(items.filter(i => i.card === card)),
    enter: g => {
      hide();
      axis = 'all';
      find('');
      const p = sorted().packs.find(p => p.own === g);
      if (p) enter(p);
    },
    wake,
    closed: hide,
    tell,
    say,
  });
  // Opening, leafing and closing leave the grid and its accessible list in place.
  // An edit to a search result can change which cards belong there.
  function refocus(previous: Item | null) {
    if ((searching() && !matches) || leafed.size) return changed();
    if (previous) {
      restoreTarget(previous);
      activate(previous);
    }
    if (open) activate(open);
    influence();
    if (!previous || !open) {
      cover(!!opened);
      shift();
    } else wake();
  }
  function show(c: Item, among = lineup(c), direction = 1) {
    shut();
    const previous = open;
    if (hover && !hover.pack) restoreTarget(hover);
    leaf = among;
    open = place = c;
    hover = null;
    move(380);
    const name = `${titleFor(c.card)}, ${c.card.home}`,
      at = leaf.indexOf(c) + 1;
    face.open(c.card, at ? among[at - 1 + direction]?.card : undefined);
    refocus(previous);
    $('room').setAttribute('aria-label', name);
    $('room').focus({ preventScroll: true });
    say(at && leaf.length > 1 ? `${name}, ${at} of ${leaf.length}` : name);
  }
  /** From the open card to the one beside it. The new one comes in from its side; the old one is back in its place at once,
   *  so that nothing flies across the screen while a person leafs through. */
  function step(way: 1 | -1) {
    const was = open;
    if (!was) return;
    const here = new Set(items),
      list = leaf.filter(c => here.has(c) || c === was),
      at = list.indexOf(was),
      to = list[at + way];
    if (at < 0 || !to) return;
    show(to, list, way);
    into(to);
    gentle = 0;
    const { x, y, w, h } = face.spot();
    set(X, to, x + w / 2 + way * w * 0.14, y + h / 2, w * WIDE, 0, 0);
    X.set(T.subarray(was.at, was.at + F), was.at);
    for (const c of [to, was]) V.fill(0, c.at, c.at + F);
    soon = list[at + way * 2] ?? null; // its sharp picture is fetched ahead
    wake();
  }
  function hide() {
    if (!open) return;
    const c = open;
    shut();
    const from = face.close();
    if (from) {
      set(X, c, from.x, from.y, from.w * WIDE, 0, 1);
      V.fill(0, c.at, c.at + F);
    }
    open = null;
    move(380);
    refocus(c);
    home(c, true);
  }

  // ---------- messages ----------
  /** Brings the cards of these pages into view, with a line around the first one for a moment. */
  function showCards(pages: string[]) {
    let c = items.find(c => pages.includes(c.card.page));
    if (!c) return home(start());
    const seen = () => order.find(o => o.on && real(o) === c);
    if (!seen() && query) find('');
    if (!seen() && openPack()) leave();
    c = seen() ?? c;
    if (!c.on) return home(start());
    const to = (c.pack && topOf(c.pack)) || c;
    place = to;
    home(to);
    if (byKeys()) return; // the keyboard has its line there already
    into(to);
    flash = { c: to, until: performance.now() + 1300 };
    wake();
  }
  /** Only for what went wrong, or when nothing would be seen of what was asked for. What has worked is seen by itself. */
  let fading: ReturnType<typeof setTimeout> | undefined;
  function tell(text: string) {
    const t = $('toast');
    t.textContent = text;
    t.hidden = false;
    clearTimeout(fading);
    fading = setTimeout(hush, 6000);
    say(text);
  }
  function hush() {
    $('toast').hidden = true;
    clearTimeout(fading);
  }

  // ---------- delete ----------
  function remove(list: Item[]) {
    const removing = new Set(list),
      gone = items.filter(c => removing.has(c)),
      inside = opened;
    if (!gone.length) return;
    if (open) hide();
    const at = lineup(list[0]).indexOf(list[0]),
      left = openPack()?.list.find(c => !removing.has(c));

    items = items.filter(c => !removing.has(c));
    for (const c of gone) {
      picked.delete(c);
      pendingPictures.delete(c);
      byCard.delete(c.card);
    }
    hover = null;
    keep(source.remove(gone.map(c => c.card)));
    regroup();
    const over = !!inside && !opened; // one card makes no pack of a site, a topic or a month: it goes on in the grid
    move(300);
    changed();
    for (const c of gone) T[c.at + 2] *= 0.8; // it shrinks a little as it vanishes
    // The keyboard goes on with the card that has taken its place.
    const rest = lineup();
    place = (over ? left : rest[clamp(at, 0, rest.length - 1)]) ?? null;
    home(place ?? start());
    say(`${what(gone)} deleted`);
  }
  function shut() {
    label.hide();
    $('packs').hidden = true;
    $('ungroup').hidden = true;
    $('files').hidden = true;
    $('more').setAttribute('aria-expanded', 'false');
  }
  /** Puts it in the middle of the button it belongs to, from which it grows. */
  function across(pop: HTMLElement, from: Element, y: string) {
    const r = from.getBoundingClientRect(),
      middle = r.left + r.width / 2,
      left = clamp(middle - pop.offsetWidth / 2, 10, innerWidth - pop.offsetWidth - 10);
    pop.style.left = `${left}px`;
    pop.style.transformOrigin = `${middle - left}px ${y}`;
    return r;
  }
  // Above the bar, over its button.
  function above(pop: HTMLElement, from: Element) {
    const up = innerHeight - $('bar').getBoundingClientRect().top + 10 - keyboard;
    across(pop, from, 'calc(100% + 10px)');
    pop.style.bottom = `calc(var(--keyboard) + ${up}px)`;
  }
  // The keyboard of a phone lies over the page; the bar stands on it.
  let keyboard = 0;
  function lifted() {
    const v = visualViewport;
    keyboard = v && v.scale < 1.05 ? Math.max(0, Math.round(innerHeight - v.height - v.offsetTop)) : 0;
    document.body.style.setProperty('--keyboard', `${keyboard}px`);
    shift();
  }
  visualViewport?.addEventListener('resize', lifted);
  visualViewport?.addEventListener('scroll', lifted);
  $('more').onclick = () => {
    const on = $('files').hidden;
    shut();
    if (!on) return;
    hush(); // in a narrow window it would lie over the list
    $('files').hidden = false;
    fit($('themes'), $('themes'), 7);
    dress(true);
    $('more').setAttribute('aria-expanded', 'true');
    above($('files'), $('more'));
    $('files').querySelector<HTMLElement>('button:not([hidden])')?.focus();
  };
  // The theme. The menu stays open, so that the themes can be compared.
  const themes = Array.from($('themes').querySelectorAll('button'));
  let worn = theme(); // the storage may be turned off, so it is not asked again
  /** `now`: the mark is there at once, as the menu opens with it. */
  function dress(now = false) {
    if ($('files').hidden) return; // nothing to measure; it is dressed as it opens
    const row = $('themes'),
      mark = $('worn');
    if (now) mark.style.transition = 'none';
    for (const b of themes) {
      const on = b.dataset.id === worn;
      b.setAttribute('aria-pressed', String(on));
      if (!on) continue;
      mark.style.setProperty('--left', `${b.offsetLeft + 3}px`);
      mark.style.setProperty('--right', `${row.clientWidth - b.offsetLeft - b.offsetWidth + 3}px`);
    }
    if (!now) return;
    getComputedStyle(mark).clipPath; // taken in before motion is allowed again
    mark.style.transition = '';
  }
  for (const b of themes)
    b.onclick = () => {
      const t = b.dataset.id as Theme;
      if (t === worn) return;
      worn = t;
      keepTheme(t);
      const put = () => {
        wear(worn);
        dress();
      };
      if (still() || !document.startViewTransition) return put();
      // It is cut short by the next choice, which is no error.
      document.startViewTransition(put).ready.catch(() => undefined);
    };
  // Chosen in another window of the collection.
  window.addEventListener('storage', e => {
    if (e.key !== THEME && e.key !== null) return;
    worn = theme();
    wear(worn);
    dress();
  });
  $('backup').onclick = async () => {
    shut();
    const done: Outcome = await source.backup().catch(e => {
      console.error(e);
      return { text: 'Couldn’t save the file' };
    });
    (done.fine ? say : tell)(done.text);
  };
  $('load').onclick = () => $('file').click();
  $<HTMLInputElement>('file').onchange = async () => {
    const f = $<HTMLInputElement>('file').files?.[0];
    shut();
    if (!f) return;
    const done: Outcome = await source.load(f).catch(e => {
      console.error(e);
      return { text: 'Couldn’t load the file' };
    });
    $<HTMLInputElement>('file').value = '';
    if (await reread()) (done.fine ? say : tell)(done.text);
  };

  // ---------- keyboard ----------
  window.addEventListener('pointerdown', e => {
    const t = e.target as Element;
    if (!t.closest('.pop, #more, #bundle, #tools, #disband')) shut();
  });
  // What is asked for with the keyboard opens without motion, see hub.css.
  window.addEventListener('keydown', () => document.body.toggleAttribute('data-keys', true), true);
  window.addEventListener('pointerdown', () => document.body.toggleAttribute('data-keys', false), true);
  window.addEventListener('keydown', e => {
    const at = document.activeElement,
      typing = at instanceof HTMLInputElement && at.type !== 'file';
    if (e.key === 'Escape') {
      if (drag?.held) {
        const { held } = drag;
        drag = null;
        unlift();
        return drop(held, null);
      }
      const files = !$('files').hidden;
      if (files || !$('packs').hidden || !$('ungroup').hidden) {
        shut();
        if (files)
          $('more').focus(); // back to the button it came from
        else answer();
        return;
      }
      // The live card listens itself; until it is there nobody else does.
      if (open) return hide();
      if (picked.size) return unpick();
      if (query) {
        find('');
        return home(start());
      }
      if (at === $('q')) return home(start());
      if (openPack()) leave();
      return;
    }
    if (
      e.key === 'Enter' &&
      !typing &&
      !e.repeat &&
      !e.isComposing &&
      !e.defaultPrevented &&
      !e.altKey &&
      !e.shiftKey
    ) {
      // The page of the open card, or straight from the grid with Cmd or Ctrl.
      const control = at?.closest('button, a');
      if (open && !control) {
        e.preventDefault();
        return face.visit();
      }
      if (!open && (e.metaKey || e.ctrlKey) && at === stage && hover && !hover.pack) return follow(real(hover));
    }
    if (e.key === ' ' && open && !typing && !e.repeat && !e.defaultPrevented && !at?.closest('button, a')) {
      e.preventDefault();
      return face.turn();
    }
    if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
    if (open) {
      if ((e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || e.shiftKey || !face.still()) return;
      e.preventDefault();
      // A key that is held down leafs no faster than the cards can be seen.
      if (e.repeat && e.timeStamp - leafedAt < 180) return;
      leafedAt = e.timeStamp;
      return step(e.key === 'ArrowRight' ? 1 : -1);
    }
    if (e.key === 'Backspace' && searching() && !picked.size && !walked) {
      $('q').focus(); // the search is being corrected, not the collection
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      // Only what was chosen on purpose, never a card on which the pointer happens to rest.
      const own = at === stage && keyed && keyed === hover && !keyed.pack ? [real(keyed)] : [],
        list = e.repeat ? [] : picked.size ? [...picked] : own;
      if (list.length) {
        e.preventDefault();
        remove(list);
      }
    } else if (/^Arrow/.test(e.key) && at === stage) {
      e.preventDefault();
      walk(e.key);
    } else if (e.key === 'Enter' && at === stage && hover) {
      if (hover.pack) enter(hover.pack);
      else show(real(hover));
    } else if (e.key.length === 1 && /\S/.test(e.key) && !e.isComposing) {
      if (openPack()) leave();
      $('q').focus(); // the letter goes straight into the search
    }
  });
  let leafedAt = 0;
  function walk(key: string) {
    const side = key === 'ArrowLeft' || key === 'ArrowRight',
      way = key === 'ArrowRight' || key === 'ArrowDown' ? 1 : -1;
    let to: Item | null = null,
      best = Infinity;
    walked = true;
    if (!hover) to = start();
    else
      for (const c of reachable()) {
        const dx = B[c.at] - B[hover.at],
          dy = B[c.at + 1] - B[hover.at + 1],
          along = (side ? dx : dy) * way,
          off = along + Math.abs(side ? dy : dx) * 2.5;
        if (c !== hover && along > 4 && off < best) {
          best = off;
          to = c;
        }
      }
    if (to) point(to);
  }

  // ---------- start ----------
  const rgb = (s: string) => (s.match(/[\d.]+/g) ?? []).slice(0, 3).map(v => Number(v) / 255);
  function tint() {
    const css = getComputedStyle(document.body);
    ground = rgb(css.backgroundColor);
    dark = ground[0] * 0.3 + ground[1] * 0.6 + ground[2] * 0.1 < 0.4;
    sheetInk = dark ? [0.24, 0.19, 0.155] : [1, 0.985, 0.97];
    paint.ground(ground, solidGround.matches);
    // The tint of the bars: opaque enough for words over any card.
    paint.tint(dark ? [0.204, 0.15, 0.12, 0.72] : [1, 0.985, 0.97, 0.64]);
    line = rgb(css.color);
    if (front) front.ink = inkOf(openPack()?.own ?? null);
    family = css.fontFamily;
    names();
    wake();
  }
  function size() {
    W = stage.clientWidth;
    H = stage.clientHeight;
    ratio = Math.min(2, devicePixelRatio || 1);
    paint.size(W, H, ratio);
    light = false;
    shift();
    face.size();
    plan();
    X.set(T);
    V.fill(0);
    label.fit();
  }
  /** Shows what the source holds now. `stay`: the person goes on from where they are. */
  async function read({ given, stay }: { given?: Awaited<ReturnType<HubSource['read']>>; stay?: boolean } = {}) {
    const all = given ?? (await source.read());
    if (open) hide();
    face.finish();
    hush();
    const id = (c: HubCard) => `${c.page} ${c.made}`,
      // The latest, but whatever is pinned is there.
      most = new Set([...all.cards.filter(c => c.pinned), ...all.cards.filter(c => !c.pinned)].slice(0, DISPLAY_LIMIT)),
      visible = all.cards.filter(c => most.has(c)),
      now = new Set(visible.map(id)),
      known = new Map(items.map(c => [id(c.card), c]));
    // The place of a card that was deleted and has come back is free too: it gets another one.
    for (const c of order) if (!now.has(id(c.card)) || known.get(id(c.card)) !== c) spare.push(c.at);
    doubles.length = 0;
    folders.clear();
    const left = all.cards.length - DISPLAY_LIMIT;
    items = visible.map(card => {
      const was = known.get(id(card));
      if (was) return Object.assign(was, { card, picture: source.picture(card) });
      const c = item(card);
      X.fill(0, c.at, c.at + F);
      T.fill(0, c.at, c.at + F);
      return c;
    });
    order = [...items];
    byCard.clear();
    pendingPictures.clear();
    for (const c of items) register(c);
    groups = all.groups;
    picked.clear();
    hover = null;
    regroup();
    without.clear();
    tiles.refresh();
    if (!stay) {
      opened = null;
      for (const [k] of TABS) scroll[k] = 0;
    }
    lent.clear();
    laid.clear();
    changed();
    // Doubles were made anew: they do not fly to their folders.
    for (const { at } of doubles) {
      X.set(T.subarray(at, at + F), at);
      V.fill(0, at, at + F);
    }
    // New cards appear in their places.
    for (const c of items)
      if (!X[c.at + 2]) {
        X.set(T.subarray(c.at, c.at + F), c.at);
        X[c.at + 4] = 0;
        V.fill(0, c.at, c.at + F);
      }
    fill();
    if (left > 0) tell(`Showing the latest ${count(items.length)}. ${left} more didn’t fit`);
  }

  /** After something was written: whether the collection could be read again. */
  async function reread(options?: Parameters<typeof read>[0]) {
    try {
      await read(options);
      return true;
    } catch (e) {
      console.error(e);
      tell('Your collection is saved but can’t be shown. Reload the page');
      return false;
    }
  }

  // ---------- cards without a picture ----------
  const broken = new WeakSet<HubCard>(),
    /** Made from their pages: the old picture stays until the new one is drawn. */
    stale = new WeakSet<HubCard>(),
    byCard = new Map<HubCard, Item>(),
    pendingPictures = new Set<Item>();
  function register(c: Item) {
    byCard.set(c.card, c);
    if (stale.has(c.card) || !source.ready(c.card)) pendingPictures.add(c);
  }
  let filling = false;
  const pause = (ms: number) => new Promise(done => setTimeout(done, ms));
  /** 0: can be seen, 1: lies under others in a pack, 2: neither. */
  const far = (c: Item) => {
    const y = T[c.at + 1];
    return c.on && T[c.at + 4] > 0.5 && y > -200 && y < H + 200 ? (c.under ? 1 : 0) : 2;
  };
  /** Draws them one after another, first of all what can be seen, and never while the person is busy with a card. */
  async function fill(missing?: HubCard) {
    const item = missing && byCard.get(missing);
    if (item) pendingPictures.add(item);
    if (filling || !pendingPictures.size) return;
    filling = true;
    while (pendingPictures.size) {
      if (open || drag || glide || document.hidden) {
        await pause(250);
        continue;
      }
      let next: Item | null = null;
      for (const c of pendingPictures) {
        if (broken.has(c.card) || (!stale.has(c.card) && source.ready(c.card))) {
          pendingPictures.delete(c);
          continue;
        }
        if (!next || far(c) < far(next)) next = c;
        if (far(next) === 0) break;
      }
      if (!next) break;
      pendingPictures.delete(next);
      const { card, at } = next,
        came = stale.delete(card);
      await face.draw(card).catch(e => {
        console.error(e);
        broken.add(card);
      });
      // It gives a little, like a card that was just put down.
      if (came && !calm.matches && byCard.get(card) === next) {
        X[at + 2] *= 0.88;
        rescan = true;
      }
      if (came) wake();
      await pause(16);
    }
    filling = false;
  }
  /** Gets everything ready that an opened card needs, piece by piece while nothing else is going on, so that the first press does not wait for it. */
  async function warm() {
    const rest = async () => {
      do await pause(120);
      while (running || open || drag || document.hidden);
    };
    await pause(500);
    await rest();
    face.warm();
    const styles = new Set(
      items
        .filter(c => c.on && !c.under)
        .sort((a, b) => T[a.at + 1] - T[b.at + 1])
        .map(c => c.card.card.style),
    );
    for (const s of styles) {
      await rest();
      await face.warm(s);
    }
  }
  /** Cards with a made-up look that can be made from their pages, first the ones that can be seen. */
  const early = () =>
    items
      .filter(c => c.card.early && opens(c.card.page))
      .sort((a, b) => far(a) - far(b))
      .map(c => c.card);
  /** The card of this page is now made from it. An opened one waits until it is put away. */
  async function remake(page: string, site: Portrait, icon: string, stopped: () => boolean): Promise<boolean> {
    while (open?.card.page === page && !stopped()) await pause(300);
    if (stopped()) return false;
    const card = items.find(c => c.card.page === page)?.card;
    if (!card?.early || !(await source.remake?.(card, site, icon))) return false;
    invalidate(card);
    broken.delete(card);
    if (byCard.has(card)) {
      stale.add(card);
      void fill(card);
    }
    return true;
  }
  // Changed on a site or in another window. What the person is doing here is finished first.
  let coming: ReturnType<typeof setTimeout> | undefined;
  const refresh = (ms = 250) => {
    clearTimeout(coming);
    coming = setTimeout(() => {
      const busy = open || drag || document.activeElement?.matches('.rename, #packname');
      if (busy) refresh(500);
      else read({ stay: true }).catch(e => console.error(e));
    }, ms);
  };
  source.watch?.(() => refresh());
  /** Opens the card of a page; it may have been made a moment ago. */
  async function reveal(page: string) {
    const find = () => items.find(c => c.card.page === page);
    if (open?.card.page === page) return;
    if (!find()) {
      clearTimeout(coming);
      if (!(await reread())) return;
    }
    const c = find();
    if (c) show(c);
    else tell('This card isn’t in your collection');
  }
  scroll.all = 0;
  await document.fonts?.ready;
  await read({ given: first });
  size();
  tint();
  for (const c of items) X[c.at + 4] = 0;
  wake();
  warm();
  // Make the folder paper once while idle.
  const pulp = makeStock();
  const prepareStock = () => {
    const { done, value: picture } = pulp.next();
    if (!done) return void requestIdleCallback(prepareStock, { timeout: 500 });
    const cv = el('canvas', { width: picture.width, height: picture.height });
    paint.stock(picture);
    cv.getContext('2d')?.putImageData(picture, 0, 0);
    cv.toBlob(b => b && document.body.style.setProperty('--stock', `url(${URL.createObjectURL(b)})`));
    wake();
  };
  requestIdleCallback(prepareStock, { timeout: 1500 });
  night.addEventListener('change', tint);
  solidGround.addEventListener('change', tint);
  new MutationObserver(tint).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  // A new size clears the canvas. `resize` comes before the frame is drawn, so it is filled again at once; an observer comes
  // after that, and the empty canvas would be seen. The observer is for a change that the window does not tell about.
  const resized = () => {
    if (W !== stage.clientWidth || H !== stage.clientHeight || ratio !== Math.min(2, devicePixelRatio || 1)) size();
  };
  window.addEventListener('resize', resized);
  new ResizeObserver(resized).observe(stage);
  stage.addEventListener('webglcontextlost', e => {
    e.preventDefault();
    $('empty').textContent = 'The graphics card stopped drawing this page. Reload it.';
  });
  return {
    read,
    reread,
    reveal,
    early,
    remake,
    go,
    find,
    tell,
    say,
    showCards,
    hush,
    shut,
    /** For the checks. */
    get state() {
      return {
        X,
        T,
        B,
        items,
        groups,
        spots,
        folders,
        riffle,
        open,
        opened,
        hover,
        running,
        face,
        axis,
        drag,
        loading,
        limit,
        scroll,
        glide: (v: number) => {
          glide = v;
          wake();
        },
        show,
        hide,
        enter,
        weak,
        /** Cards whose picture has to be drawn yet. */
        missing: items.filter(c => !source.ready(c.card)).length,
      };
    },
  };
}
