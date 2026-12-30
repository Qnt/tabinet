import { roll } from '../../src/engine/cards.ts';
import type { Portrait, Style } from '../../src/engine/types';
import type { SavedCard } from '../../src/store/cards';
import deck from '../hub/deck.json' with { type: 'json' };
import sites from '../hub/portraits.json' with { type: 'json' };

export const originals: SavedCard[] = deck.map(d => {
  const portrait = sites[d.art] as unknown as Portrait;
  const made = Date.parse(d.date);
  return {
    page: d.url,
    site: d.host,
    title: d.page,
    made,
    changed: made,
    icon: '',
    groups: [],
    pins: [],
    v: 2,
    portrait,
    card: roll(portrait, d.seed, { style: d.style as Style }),
  };
});

// Exercise repeated sites without letting identical copies stand in for new layouts.
// A reproducible stress case, not a population estimate. Icons always stay local.
let state = 713;
function next() {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  return state;
}
export const groups = Array.from({ length: 10 }, (_, i) => ({
  id: 'group-' + i,
  name: 'Pack ' + i,
  made: 1700000000000 + i,
}));
export const cards = Array.from({ length: 1000 }, (_, i) => {
  const c = structuredClone(originals[i % originals.length]);
  const p = c.portrait;
  const url = new URL(c.page);
  url.searchParams.set('entry', String(next()));
  c.page = p.url = url.href;
  c.made = c.changed = 1700000000000 + next();
  c.groups = [groups[i % groups.length].id];
  for (const b of p.blocks)
    for (const k of [1, 2, 3, 4] as const) b[k] = Math.max(0, Math.round(b[k] * 1000) + (next() % 11) - 5) / 1000;
  c.card = roll(p, next() % 100000, { style: c.card.style });
  if (i % 4 === 0) {
    c.note = 'Read again ' + next();
    c.noted = c.made;
  }
  if (i % 7 === 0) {
    c.called = 'Favorite ' + next();
    c.renamed = c.made;
    c.pins = ['name'];
    c.card.name = c.called;
  }
  return c;
});
