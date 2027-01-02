import { expect, test } from 'bun:test';
import { createPress, FEEL, feel, TAPS } from '../../src/card/press';
import { STYLES } from '../../src/engine/cards';

const run = (p: ReturnType<typeof createPress>, seconds: number, f: (typeof FEEL)['foil']) => {
  let moving = true;
  for (let t = 0; t < seconds; t += 1 / 60) moving = p.step(1 / 60, f);
  return moving;
};

test('every material has an answer of its own and comes to rest', () => {
  expect(new Set(Object.values(FEEL).map(f => f.skin)).size).toBe(STYLES.length);
  for (const [style] of STYLES) {
    const f = feel(style, false),
      p = createPress();
    p.down(0.3, 0.2, true);
    p.up();
    p.step(0.05, f);
    p.step(0.04, f);
    expect(p.body(f).size).toBeGreaterThan(f.sink * 0.1); // a quick tap is seen too
    expect(run(p, 3, f)).toBe(false);
    expect(p.seen).toBe(false);
    expect(p.body(f)).toEqual({ size: 0, x: 0, y: 0 });
  }
});

test('a held card stays down without asking for frames, and comes up when it is let go', () => {
  const f = feel('foil', false),
    p = createPress();
  p.down(0.5, 0, true);
  expect(run(p, 3, f)).toBe(false);
  expect(p.body(f).size).toBeCloseTo(f.sink, 5);
  p.up();
  expect(p.step(1 / 60, f)).toBe(true);
  expect(run(p, 3, f)).toBe(false);
  expect(p.body(f).size).toBe(0);
});

test('quick presses go on side by side, the oldest gives way', () => {
  const p = createPress(),
    f = feel('tile', false);
  for (let i = 0; i < TAPS + 2; i++) {
    p.down(i / 10, 0, true);
    p.step(0.02, f);
  }
  const ages = [3, 7, 11].map(i => p.sent()[i]);
  expect(ages.every(a => a > 0)).toBe(true);
  expect(p.sent()[0]).toBeCloseTo(0.2);
});

test('with reduced motion the body stays where it is', () => {
  const p = createPress(),
    f = feel('insert', true);
  p.down(0.4, 0.4, true);
  p.step(0.05, f);
  expect(p.body(f)).toEqual({ size: 0, x: 0, y: 0 });
});
