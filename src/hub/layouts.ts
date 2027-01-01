// Where things stand. Nothing here knows about cards: a layout gives places for so many of them.
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v)),
  mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** The same number from 0 to 1 for the same `n`, every time. */
export const chance = (n: number) => {
  let t = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  t ^= t >>> 13;
  t = Math.imul(t, 0xc2b2ae35);
  return ((t ^ (t >>> 16)) >>> 0) / 4294967296;
};

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** The middle of a card and its width. */
export interface Place {
  x: number;
  y: number;
  w: number;
}
export interface Layout {
  places: Place[];
  /** Height that does not fit into the box. */
  rest: number;
}
/** Room above a pack for the tab of its folder. */
const tabRoom = (w: number) => 34 + w * 0.03;
/** Between the packs and the cards that are in none. */
const APART = 66;
/** What stands on one shelf: first so many packs, then so many cards. */
type Shelf = readonly [packs: number, loose: number];
/** All in one size, as large as the space allows. Nothing when they would be too small. */
function fit(all: readonly Shelf[], box: Box, most = 230): Place[] | null {
  const gap = 26,
    apart = (APART - gap) * Math.max(0, all.length - 1);
  let best = 0,
    cols = 1;
  for (let c = 1; c <= Math.max(...all.map(([p, l]) => p + l)); c++) {
    const up = all.reduce((n, [p]) => n + Math.ceil(p / c), 0),
      r = all.reduce((n, [p, l]) => n + Math.ceil((p + l) / c), 0),
      w = Math.min(
        (box.w - gap * (c - 1)) / c,
        (box.h - gap * (r - 1) - apart - up * 34) / (r * 1.2 + up * 0.03),
        most,
      );
    // Of equal sizes the one with more columns: a few cards fill a row before they start the next.
    if (w >= best) {
      best = w;
      cols = c;
    }
  }
  if (best < 118) return null;
  const places: Place[] = [];
  let y = box.y;
  all.forEach(([packs, loose], s) => {
    if (s) y += APART - gap;
    for (let from = 0; from < packs + loose; from += cols) {
      if (from < packs) y += tabRoom(best);
      for (let i = from; i < Math.min(from + cols, packs + loose); i++)
        places.push({ x: box.x + (i - from) * (best + gap) + best / 2, y: y + best * 0.6, w: best });
      y += best * 1.2 + gap;
    }
  });
  return places;
}

/** Packs in rows of their own, below them the cards that are in none. Rows hold more and more: what comes first stands large, what comes last gets small.
 *  `pinned`: how many of the packs and of the cards, the first ones, share a shelf above all others. The places are those of the packs, then those of the cards. */
export function shelves(packs: number, loose: number, box: Box, [p, l]: Shelf = [0, 0]): Layout {
  const all = (
      [
        [p, l],
        [packs - p, 0],
        [0, loose - l],
      ] as const
    ).filter(([a, b]) => a + b),
    /** From shelf after shelf to packs and cards. */
    sorted = (list: Place[]) => [
      ...list.slice(0, p),
      ...list.slice(p + l, packs + l),
      ...list.slice(p, p + l),
      ...list.slice(packs + l),
    ];
  const same = all.length ? fit(all, box) : null;
  if (same) return { places: sorted(same), rest: 0 };
  const first = clamp(Math.round(box.w / 265), 2, 6),
    most = Math.max(first + 1, Math.min(first * 2, Math.floor(box.w / 128))),
    places: Place[] = [];
  let y = box.y,
    r = 0;
  for (const [tabs, others] of all) {
    const n = tabs + others;
    if (r) y += APART - 20;
    for (let left = n, last = 0; left > 0; r++) {
      const full = Math.min(most, first + Math.floor(r * 0.8)),
        k = Math.min(full, left),
        // The last row keeps the size of the one above, however few cards it has.
        wide = k < last ? last : last ? k : full,
        gap = clamp((box.w / wide) * 0.11, 10, 28),
        w = Math.min((box.w - gap * (wide - 1)) / wide, 250);
      if (n - left < tabs) y += tabRoom(w);
      for (let i = 0; i < k; i++) places.push({ x: box.x + i * (w + gap) + w / 2, y: y + w * 0.6, w });
      y += w * 1.2 + gap;
      left -= k;
      last = k;
    }
  }
  return { places: sorted(places), rest: Math.max(0, y - box.y - box.h) };
}

/** An opened pack: its folder has grown into a sheet in front of the grid, with the cards on it and the tab still on top. */
interface Sheet extends Layout {
  sheet: Box;
  /** As wide as the tab can be. */
  tab: Box;
}
/** `like`: how wide the cards of the grid behind are; here they are a little larger. */
export function sheet(n: number, W: number, H: number, like: number): Sheet {
  const phone = W < 640,
    edge = phone ? 14 : clamp(W * 0.1, 36, 200),
    pad = phone ? 14 : 36,
    gap = phone ? 14 : 32,
    tab = 50,
    margin = phone ? 14 : 22,
    room = W - edge * 2 - pad * 2,
    most = clamp(like * 1.12, 120, 290);
  let cols = phone ? 2 : clamp(Math.floor((room + gap) / (most + gap)), 1, 6);
  // Two full rows look better than a full one and a stray card.
  if (n <= cols) cols = Math.max(n, phone ? 2 : 1);
  else if (n <= cols * 2) cols = Math.ceil(n / 2);
  const rows = Math.max(1, Math.ceil(n / cols)),
    fits = ((H - margin * 2 - tab - pad * 2 + gap) / rows - gap) / 1.2, // so wide that the whole sheet is seen
    wide = Math.min(most, (room - gap * (cols - 1)) / cols),
    w = fits > like && !phone ? Math.min(wide, fits) : wide,
    all = cols * w + gap * (cols - 1),
    inner = Math.min(room, Math.max(all, phone ? room : 440)),
    h = pad * 2 + rows * (w * 1.2 + gap) - gap,
    x = (W - inner) / 2 - pad,
    y = tab + Math.max(margin, (H - h - tab) / 2),
    left = (W - all) / 2;
  return {
    sheet: { x, y, w: inner + pad * 2, h },
    tab: { x, y: y - tab, w: inner + pad * 2, h: tab },
    places: Array.from({ length: n }, (_, i) => ({
      x: left + (i % cols) * (w + gap) + w / 2,
      y: y + pad + Math.floor(i / cols) * (w * 1.2 + gap) + w * 0.6,
      w,
    })),
    rest: Math.max(0, y + h + margin - H),
  };
}
