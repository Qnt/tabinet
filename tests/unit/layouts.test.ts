import { expect, test } from 'bun:test';
import { shelves } from '../../src/hub/layouts';

const box = { x: 40, y: 40, w: 1200, h: 660 },
  top = (p: { y: number; w: number }) => p.y - p.w * 0.6,
  bottom = (p: { y: number; w: number }) => p.y + p.w * 0.6;

test('packs stand in rows of their own, above the cards that are in none, with room for their tabs', () => {
  for (const [packs, loose] of [
    [1, 1],
    [3, 5],
    [4, 60],
    [23, 300],
    [160, 9],
  ]) {
    const { places } = shelves(packs, loose, box),
      own = places.slice(0, packs),
      rest = places.slice(packs);
    expect(places).toHaveLength(packs + loose);
    expect(Math.min(...rest.map(top)) - Math.max(...own.map(bottom))).toBeGreaterThan(50);
    expect(Math.min(...own.map(top)) - box.y).toBeGreaterThanOrEqual(34);
    const rows = [...new Set(own.map(p => p.y))].map(y => own.filter(p => p.y === y)[0]);
    for (let i = 1; i < rows.length; i++) expect(top(rows[i]) - bottom(rows[i - 1])).toBeGreaterThanOrEqual(44);
    for (const p of places) expect(p.x + p.w / 2).toBeLessThanOrEqual(box.x + box.w + 0.01);
  }
});

test('without packs, or with nothing else, there is no empty shelf', () => {
  expect(top(shelves(0, 40, box).places[0])).toBeCloseTo(box.y);
  expect(shelves(0, 0, box)).toEqual({ places: [], rest: 0 });
  const only = shelves(3, 0, box);
  expect(only.places).toHaveLength(3);
  expect(only.rest).toBe(0);
});

test('what is pinned shares one shelf above all others', () => {
  for (const [packs, loose, p, l] of [
    [3, 5, 1, 2],
    [3, 5, 0, 1],
    [23, 300, 2, 9],
    [2, 90, 2, 0],
  ]) {
    const { places } = shelves(packs, loose, box, [p, l]),
      first = [...places.slice(0, p), ...places.slice(packs, packs + l)],
      rest = [...places.slice(p, packs), ...places.slice(packs + l)];
    expect(places).toHaveLength(packs + loose);
    expect(Math.min(...rest.map(top)) - Math.max(...first.map(bottom))).toBeGreaterThan(40);
    expect(Math.min(...first.map(top)) - box.y).toBeGreaterThanOrEqual(p ? 34 : 0);
    expect(new Set(places.map(q => `${q.x} ${q.y}`)).size).toBe(places.length);
  }
  const { places } = shelves(1, 40, box, [1, 1]);
  expect(places[1].y).toBe(places[0].y); // a card beside a pack
});

test('a few cards fill a row before they start the next', () => {
  const wide = { ...box, w: 1370 },
    rows = (n: number) => {
      const { places } = shelves(0, n, wide);
      return [...new Set(places.map(p => p.y))].map(y => places.filter(p => p.y === y).length);
    };
  expect(rows(2)).toEqual([2]);
  expect(rows(4)).toEqual([4]);
  expect(rows(7)).toEqual([5, 2]);
  expect(shelves(0, 4, wide).places[0].w).toBe(230);
});
