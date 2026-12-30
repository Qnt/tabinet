import { expect, test } from 'bun:test';
import { stripSizes } from '../../src/engine/strips';

test('a browser with a 3.5 ms fence delay can still grow a two millisecond strip', () => {
  const strips = stripSizes();
  strips.record('foil', 420, 4, 300); // first compile
  let y = 0;
  for (let frames = 0; frames < 30 && y < 500; frames++) {
    const rows = strips.rows('foil', 420, 2);
    strips.record('foil', 420, rows, 3.5 + rows / 60);
    y += rows;
  }
  expect(y).toBeGreaterThanOrEqual(500);
  expect(strips.rows('patch', 420, 2)).toBe(4);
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
