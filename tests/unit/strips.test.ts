import { expect, test } from 'bun:test';
import { FIRST_ROWS, stripSizes } from '../../src/engine/strips';

test('a browser with a 3.5 ms fence delay can still grow a two millisecond strip', () => {
  const strips = stripSizes();
  strips.quiet(3.5);
  strips.record('foil', 420, 4, 300); // first compile
  let y = 0;
  for (let frames = 0; frames < 30 && y < 500; frames++) {
    const rows = strips.rows('foil', 420, 2);
    strips.record('foil', 420, rows, 3.5 + rows / 60);
    y += rows;
  }
  expect(y).toBeGreaterThanOrEqual(500);
  expect(strips.rows('patch', 420, 2)).toBe(FIRST_ROWS);
});

test('slower draws shrink strips, and a busy frame never gets more work than a quiet one', () => {
  const strips = stripSizes();
  strips.record('water', 400, 4, 0.5);
  const rows = strips.rows('water', 400, 2);
  expect(rows).toBeLessThan(strips.rows('water', 400, 6));
  expect(strips.rows('water', 800, 2)).toBeLessThan(rows);
  strips.record('water', 400, rows, 20);
  expect(strips.rows('water', 400, 2)).toBeLessThan(rows);
  for (let i = 0; i < 20; i++) strips.record('water', 400, 4, 30);
  expect(strips.rows('water', 400, 2)).toBe(4);
});

test('a card of a fast computer takes a few strips, though every answer comes after 4 ms', () => {
  const strips = stripSizes();
  strips.quiet(4.2);
  let y = 0,
    frames = 0;
  for (; y < 1000; frames++) {
    const rows = strips.rows('pearl', 850, 6);
    strips.record('pearl', 850, rows, 4.2 + rows / 400);
    y += rows;
  }
  expect(frames).toBeLessThanOrEqual(6);
});

test('a slow graphics card is not taken for a slow answer', () => {
  const strips = stripSizes();
  strips.quiet(4);
  let longest = 0;
  for (let i = 0; i < 12; i++) {
    const rows = strips.rows('neon', 850, 6),
      ms = 4 + rows; // a millisecond a row
    strips.record('neon', 850, rows, ms);
    if (i > 1) longest = Math.max(longest, ms);
  }
  expect(longest).toBeLessThan(25);
});

test('one quick answer does not make the strips small for good', () => {
  const strips = stripSizes();
  let y = 0,
    frames = 0;
  strips.quiet(4);
  for (; y < 1000 && frames < 200; frames++) {
    const rows = strips.rows('pearl', 850, 2),
      wait = frames === 1 ? 1.2 : 4;
    strips.record('pearl', 850, rows, wait + rows / 400);
    strips.quiet(wait);
    y += rows;
  }
  expect(frames).toBeLessThanOrEqual(10);
});

test('the drawing of a slow graphics card that answers at once stays within the budget', () => {
  for (const budget of [2, 6]) {
    const strips = stripSizes();
    strips.quiet(0.5);
    for (let i = 0; i < 20; i++) {
      const rows = strips.rows('neon', 850, budget);
      if (i) expect(rows * 0.28).toBeLessThan(budget * 1.1);
      strips.record('neon', 850, rows, 0.5 + rows * 0.28);
      strips.quiet(0.5);
    }
  }
});
