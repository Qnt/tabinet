// A sample collection for the prototype page: 50 pages of museums, reference works and open source, read on 25 December 2026. Nothing is kept after the page is closed.
import { roll } from '../../src/card/entry';
import type { Portrait, Style } from '../../src/engine/types';
import { SMALL } from '../../src/hub/painter';
import type { GoneCard, HubCard, HubSource } from '../../src/hub/source';
import type { Group } from '../../src/store/cards';
import deck from './deck.json';
import sites from './portraits.json';

interface Sample {
  /** The cell in small.webp and the place in portraits.json. */
  art: number;
  /** The name of the sharp picture. */
  file: number;
  name: string;
  home: string;
  page: string;
  host: string;
  url: string;
  tag: string;
  style: string;
  seed: number;
  date: string;
}
const DECK = deck as Sample[],
  PORTRAITS = sites as unknown as Portrait[],
  CELLS = 12;
export const AMOUNTS = [12, DECK.length, 500];
const PACKS: [string, number[]][] = [
  ['Read tonight', [13, 24, 26, 27, 34, 45]],
  ['Museums', [0, 7, 20, 30, 33, 36]],
  ['Trip to Japan', [1, 2, 16]],
];

async function picture(name: string, options?: ImageBitmapOptions) {
  const r = await fetch(`./${name}`);
  if (!r.ok) throw new Error(name);
  return createImageBitmap(await r.blob(), options);
}

export async function createSample(): Promise<HubSource & { amount(n: number): void }> {
  const small = await picture('small.webp');
  let amount = DECK.length;
  let all: { cards: HubCard[]; groups: Group[] } | null = null,
    places = new Map<HubCard, number>(); // the sample is not in the order of its dates
  const arrange = () => all?.cards.sort((a, b) => (places.get(a) ?? 0) - (places.get(b) ?? 0));
  const from = new WeakMap<HubCard, Sample>(),
    bin = new Map<string, GoneCard>(),
    drawn = new WeakMap<HubCard, { key: string; picture: HTMLCanvasElement }>();
  let turns = 0;
  function card(d: Sample, round: number): HubCard {
    const portrait = PORTRAITS[d.art],
      day = new Date(`${d.date}T12:00`);
    day.setMonth(day.getMonth() - round * 11); // a bigger collection repeats the sample with older dates
    let design: HubCard['card'] | null = null;
    const c = {
      pins: [],
      v: 2,
      page: round ? `${d.url}#${round}` : d.url,
      site: d.host,
      title: d.page,
      made: day.getTime(),
      changed: day.getTime(),
      icon: '',
      groups: [],
      portrait,
      home: d.home,
      topic: d.tag,
    } as unknown as HubCard;
    // Designs are worked out only when somebody asks for one.
    Object.defineProperty(c, 'card', {
      enumerable: true,
      configurable: true,
      get: () => (design ??= roll(portrait, d.seed, { style: d.style as Style })),
      set: v => {
        design = v;
      },
    });
    from.set(c, d);
    return c;
  }
  const only = 'This is a demo. In the extension, your cards are saved to a file and loaded back from it.';
  const nothing = async () => {};
  return {
    topics: true,
    ready: () => true,
    amount(n) {
      amount = n;
      all = null;
      bin.clear();
    },
    async read() {
      if (all) return { cards: [...all.cards], groups: [...all.groups] };
      const cards = Array.from({ length: amount }, (_, i) => card(DECK[i % DECK.length], Math.floor(i / DECK.length)));
      const groups: Group[] = PACKS.map(([name], i) => ({ id: `sample-${i}`, name, made: 0 }));
      PACKS.forEach(([, arts], i) => {
        for (const c of cards.slice(0, DECK.length))
          if (arts.includes(from.get(c)?.art ?? -1)) c.groups.push(groups[i].id);
      });
      all = { cards, groups };
      places = new Map(cards.map((c, i) => [c, i]));
      return { cards: [...cards], groups: [...groups] };
    },
    picture: c => drawn.get(c)?.key ?? `art ${from.get(c)?.art ?? c.page}`,
    async small(c) {
      const cv = document.createElement('canvas'),
        x = cv.getContext('2d') as CanvasRenderingContext2D,
        [w, h] = SMALL,
        art = from.get(c)?.art;
      cv.width = w;
      cv.height = h;
      const own = drawn.get(c);
      if (own) x.drawImage(own.picture, 0, 0, w, h);
      else if (art !== undefined) x.drawImage(small, (art % CELLS) * w, Math.floor(art / CELLS) * h, w, h, 0, 0, w, h);
      return cv;
    },
    async sharp(c) {
      const own = drawn.get(c),
        d = from.get(c);
      if (own) return createImageBitmap(own.picture, { premultiplyAlpha: 'premultiply' });
      return d ? picture(`art/${d.file}.webp`, { premultiplyAlpha: 'premultiply' }) : null;
    },
    icon: async () => null, // the icons belong to the sites
    async redrawn(c, picture) {
      drawn.set(c, { key: `drawn ${++turns}`, picture });
    },
    save: nothing,
    async remove(cards) {
      if (!all) return;
      const pages = new Set(cards.map(c => c.page));
      for (const c of all.cards) if (pages.has(c.page)) bin.set(c.page, Object.assign(c, { deleted: Date.now() }));
      all.cards = all.cards.filter(c => !pages.has(c.page));
    },
    deleted: async () => [...bin.values()].reverse(),
    async restore(pages) {
      const back = pages.flatMap(p => bin.get(p) ?? []);
      for (const c of back) bin.delete(c.page);
      all?.cards.push(...back);
      arrange();
      return back.map(c => c.page);
    },
    async erase(pages) {
      for (const p of pages) bin.delete(p);
    },
    async putGroup(g) {
      if (all) all.groups = [g, ...all.groups.filter(o => o.id !== g.id)];
    },
    async removeGroup(g) {
      if (all) all.groups = all.groups.filter(o => o.id !== g.id);
    },
    regroup: nothing,
    pin: nothing,
    note: nothing,
    rename: nothing,
    backup: async () => ({ text: only }),
    load: async () => ({ text: only }),
  };
}
