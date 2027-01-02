import { expect, test } from 'bun:test';
import samples from '../../playground/samples.json';
import { mend, roll } from '../../src/card/entry';
import * as Cards from '../../src/engine/cards';
import { DETAILS, VARIANTS } from '../../src/engine/cards';
import { hash } from '../../src/engine/core';
import type { Card, Portrait, Style } from '../../src/engine/types';

const SITES = samples as unknown as Portrait[];
const defs = (style: Style) => Object.fromEntries(DETAILS[style].map(d => [d.key, d.def]));

// A stored card is only its data: if the order of random calls or a control's name changes, people's cards change with it.
test('a card made from a page and a non-zero seed never changes', () => {
  const all = SITES.flatMap(s =>
    Cards.STYLES.flatMap(([style]) => [1, 7, 500].map(seed => Cards.roll(s, seed, { style }))),
  );
  expect(Bun.hash(JSON.stringify(all)).toString(16)).toMatchSnapshot();
});

test('an automatic card never changes', () => {
  const all = SITES.flatMap(s => Cards.STYLES.map(([style]) => Cards.roll(s, 0, { style })));
  expect(Bun.hash(JSON.stringify(all)).toString(16)).toMatchSnapshot();
});

test('an automatic card keeps its material and colours', () => {
  const look = SITES.flatMap(s =>
    Cards.STYLES.map(([style]) => {
      const card = Cards.roll(s, 0, { style });
      return { style: card.style, seed: card.seed, colors: card.colors };
    }),
  );
  expect(Bun.hash(JSON.stringify(look)).toString(16)).toBe('699eb14044d893c5');
});

test('every automatic variant is valid and distinct', () => {
  const s = SITES[0];
  for (const [style] of Cards.STYLES) {
    const variants = VARIANTS[style].map(v => v.details);
    expect(variants.length).toBeGreaterThanOrEqual(3);
    expect(variants.length).toBeLessThanOrEqual(5);
    expect({ ...defs(style), ...variants[0] }).toEqual(defs(style));
    expect(new Set(variants.map(v => JSON.stringify({ ...defs(style), ...v }))).size).toBe(variants.length);
    for (const variant of variants) {
      for (const [key, value] of Object.entries(variant)) {
        const d = DETAILS[style].find(x => x.key === key);
        if (!d) throw Error(style + ' has no ' + key);
        if (d.type === 'choice') {
          expect(d.options.some(o => o[0] === value)).toBe(true);
          if (d.roll) expect(d.roll).toContain(value);
        } else {
          expect(typeof value).toBe('number');
          expect(value).toBeGreaterThanOrEqual(d.min);
          expect(value).toBeLessThanOrEqual(d.max);
          expect(Math.abs(value - Math.round((value - d.min) / d.step) * d.step - d.min)).toBeLessThan(1e-7);
          expect(value).toBeGreaterThanOrEqual(d.roll[0]);
          expect(value).toBeLessThanOrEqual(d.roll[1]);
        }
      }
      const base = Cards.roll(s, 0, { style });
      const card = { ...base, ...variant } as Card;
      expect(Cards.clean(card)).toEqual(card);
    }
  }
});

test('over many paths of one host every variant is reached', () => {
  const base = { ...SITES[0], host: 'test.example', path: '/p0' };
  for (const [style] of Cards.STYLES) {
    const variants = VARIANTS[style].map(v => v.details),
      seen = new Set<number>();
    for (let i = 0; i < 4000; i++) {
      const card = Cards.roll({ ...base, path: '/p' + i }, 0, { style });
      const row = card as unknown as Record<string, unknown>;
      const at = variants.findIndex(v => {
        const full = { ...defs(style), ...v } as Record<string, unknown>;
        return DETAILS[style].every(d => d.key === 'car' || row[d.key] === full[d.key]);
      });
      if (at >= 0) seen.add(at);
    }
    expect(seen.size).toBe(variants.length);
  }
});

test('the letters and corners of a page make some variants more likely', () => {
  const share = (style: Style, page: Partial<Portrait>, key: string, value: string) => {
    let n = 0;
    for (let i = 0; i < 2000; i++)
      if (Cards.get(Cards.roll({ ...SITES[0], ...page, path: '/p' + i }, 0, { style }), key) === value) n++;
    return n / 2000;
  };
  expect(share('glass', { round: 1 }, 'pattern', 'lens')).toBeGreaterThan(
    share('glass', { round: 0 }, 'pattern', 'lens') + 0.1,
  );
  expect(share('engraving', { font: 'serif' }, 'layout', 'centre')).toBeGreaterThan(
    share('engraving', { font: 'sans' }, 'layout', 'centre') + 0.1,
  );
});

test('pages that differ in the query alone get different variants', () => {
  const s = SITES[0],
    looks = Array.from({ length: 40 }, (_, i) =>
      JSON.stringify(Cards.roll({ ...s, url: `https://${s.host}/watch?v=${i}` }, 0, { style: 'tile' })),
    );
  expect(new Set(looks).size).toBe(VARIANTS.tile.length);
});

test('advertising tags and the place on the page do not change the variant', () => {
  const s = SITES[0],
    page = `https://${s.host}/watch?v=7`,
    look = (url: string) => Cards.roll({ ...s, url }, 0, { style: 'tile' });
  for (const same of [`${page}&utm_source=x`, `${page}&fbclid=abc`, `${page}#top`])
    expect(look(same)).toEqual(look(page));
  for (let i = 0; i < 20; i++) expect(look(`https://${s.host}/?utm_source=${i}`)).toEqual(look(`https://${s.host}/`));
});

test('a material taken off and put on again is the same', () => {
  for (const s of SITES)
    for (const [other] of Cards.STYLES) {
      const was = Cards.roll(s, 0);
      expect(Cards.wear(Cards.wear(was, other, s), was.style, s)).toEqual(was);
    }
});

test('special cases win over an automatic variant', () => {
  const plain = { ...SITES[0], blocks: SITES[0].blocks.filter(b => b[0] !== 'm') };
  expect(Cards.get(Cards.roll(plain, 0, { style: 'engraving' }), 'lines')).toBe('waves');
  const dark = {
    ...SITES[0],
    bg: '#000000',
    colors: [['#000000', 1]] as [string, number][],
    pix: undefined,
  };
  expect(Cards.get(Cards.roll(dark, 0, { style: 'water' }), 'time')).toBe('night');
  for (const s of SITES) {
    const card = Cards.roll(s, 0, { style: 'insert' }),
      n = hash(s.host + ' car');
    expect(Cards.get(card, 'car')).toBe(['coupe', 'coupe', 'sedan', 'jeep'][n % 4]);
  }
});

test('odd font and round values do not break an automatic card', () => {
  const odd = [undefined, null, 42, {}, '', 'serif', 'Georgia', NaN, Infinity, -5, 2];
  for (const font of odd)
    for (const round of odd) {
      const s = { ...SITES[0], font, round } as unknown as Portrait;
      for (const [style] of Cards.STYLES) {
        const card = Cards.roll(s, 0, { style });
        expect(Cards.clean(card)).toEqual(card);
        expect(Cards.roll(s, 0, { style })).toEqual(card);
      }
    }
});

test('every random card has the edge of its own material', () => {
  for (const s of SITES) for (let i = 0; i < 60; i++) expect(roll(s, i).edge).toBe('own');
});

test('the edge can not be chosen, and a stored card with another one gets its own back', () => {
  const s = SITES[0];
  for (const [style] of Cards.STYLES) {
    const was = Cards.roll(s, 3, { style }),
      card = { ...was, edge: 'holes' } as unknown as Card;
    expect(Cards.controls(style).some(c => c.key === 'edge')).toBe(false);
    expect(mend({ card, pins: ['style', 'edge'], v: 2 }, s)).toEqual({ card: was, pins: ['style'], v: 2 });
    expect(Cards.clean(card)).toEqual(was);
  }
});

test('a card in a material that is gone keeps its name and colours', () => {
  const s = SITES[0],
    was = Cards.roll(s, 3, { style: 'foil' }),
    e = mend({ card: { ...was, style: 'chrome', name: 'Мой' } as unknown as Card, pins: ['name', 'style'], v: 2 }, s);
  expect(Cards.STYLES.some(x => x[0] === e?.card.style)).toBe(true);
  expect(e?.card.name).toBe('Мой');
  expect(e?.card.colors).toEqual(was.colors);
  expect(e?.pins).toEqual(['name']);
});

test('the material of the automatic card is known from the address alone', () => {
  for (let i = 0; i < 60; i++) {
    const s = { ...SITES[i % SITES.length], path: i ? '/p' + i : undefined };
    expect(Cards.styleFor({ host: s.host, path: s.path })).toBe(Cards.roll(s, 0).style);
  }
});
