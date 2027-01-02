import { expect, test } from 'bun:test';
import { apart, contrast, rgb, toHex, toLch } from '../../playground/hub/oklch';
import { onAccent, PALETTES, ROLES, softOf, wearing } from '../../playground/hub/palettes';
import { INKS } from '../../src/hub/inks';

test('a color comes back from lightness, chroma and hue as it was', () => {
  for (const p of PALETTES)
    for (const s of [p.light, p.dark])
      for (const hex of [...ROLES.map(r => s[r]), ...s.folders]) expect(toHex(toLch(hex))).toBe(hex);
  for (const hex of ['#000000', '#ffffff', '#ff0000', '#00ff00', '#0000ff']) expect(toHex(toLch(hex))).toBe(hex);
});

test('a color no screen can show keeps its lightness and hue', () => {
  const [l, c, h] = toLch(toHex([0.7, 0.4, 150]));
  expect(Math.abs(l - 0.7)).toBeLessThan(0.01);
  expect(Math.abs(h - 150)).toBeLessThan(2);
  expect(c).toBeLessThan(0.4);
});

test('words can be read in every palette', () => {
  expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
  for (const p of PALETTES)
    for (const s of [p.light, p.dark]) {
      expect(contrast(s.text, s.background)).toBeGreaterThan(4.5);
      expect(contrast(s.text, s.controls)).toBeGreaterThan(4.5);
      expect(contrast(onAccent(s.accent), s.accent)).toBeGreaterThan(4.5);
    }
});

// The rules of docs/colors.md. The five after the first were mixed by eye, before the rules.
const ruled = PALETTES.filter((_, i) => i < 1 || i > 5),
  sides = ruled.flatMap(p => [[p.name, p.light] as const, [`${p.name}, dark`, p.dark] as const]),
  /** A strong red-green color blindness, Machado and others, 2009. */
  BLIND = [
    [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
    [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
  ],
  seen = (hex: string, m: number[]) => {
    const c = rgb(hex).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return `#${[0, 3, 6]
      .map(i => {
        const v = Math.min(1, Math.max(0, m[i] * c[0] + m[i + 1] * c[1] + m[i + 2] * c[2]));
        return Math.round((v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055) * 255)
          .toString(16)
          .padStart(2, '0');
      })
      .join('')}`;
  },
  nearest = (all: string[]) => Math.min(...all.flatMap((a, i) => all.slice(i + 1).map(b => apart(a, b))));

test('there are twenty palettes, each with a name of its own', () => {
  expect(PALETTES.length).toBe(20);
  expect(new Set(PALETTES.map(p => p.name)).size).toBe(20);
});
test.each(sides)('%s: words, quiet words and the accent can be seen', (_, s) => {
  for (const on of [s.background, s.controls]) {
    expect(contrast(s.text, on)).toBeGreaterThanOrEqual(7);
    expect(contrast(softOf(s), on)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(s.accent, on)).toBeGreaterThanOrEqual(3);
  }
  expect(contrast(onAccent(s.accent), s.accent)).toBeGreaterThanOrEqual(4.5);
});
test.each(sides)('%s: the ground is calm, controls lie above it, the accent is the clearest', (_, s) => {
  const [ground, controls, accent] = [s.background, s.controls, s.accent].map(toLch);
  expect(ground[1]).toBeLessThan(0.035);
  expect(controls[0] - ground[0]).toBeGreaterThan(0.05);
  expect(accent[1]).toBeGreaterThan(ground[1] * 2);
});
test.each(sides)('%s: folders differ, also for the color blind', (_, s) => {
  expect(nearest(s.folders)).toBeGreaterThan(0.08);
  for (const m of BLIND) expect(nearest(s.folders.map(f => seen(f, m)))).toBeGreaterThan(0.04);
});
test.each(sides)('%s: every folder can be told from the ground', (_, s) => {
  for (const f of s.folders) expect(apart(f, s.background)).toBeGreaterThan(0.05);
});
test('no two palettes are alike', () => {
  for (const [i, a] of ruled.entries())
    for (const b of ruled.slice(i + 1))
      expect(apart(a.light.background, b.light.background) + apart(a.light.accent, b.light.accent)).toBeGreaterThan(
        0.06,
      );
});

test('the extension wears the first palette', async () => {
  const { css, inks } = wearing(PALETTES[0]),
    near = (a: unknown, b: unknown) => {
      if (typeof a === 'number') expect(a).toBeCloseTo(b as number, 2);
      else for (const k of Object.keys(a as object)) near((a as never)[k], (b as never)[k]);
    };
  near(inks, INKS);
  const worn = await Bun.file(new URL('../../src/card/palette.css', import.meta.url)).text(),
    tokens = (text: string) =>
      Object.fromEntries(
        Array.from(text.slice(0, text.indexOf('}')).matchAll(/(--[\w-]+): ([^;]+);/g), m => [m[1], m[2]]),
      );
  expect(tokens(worn)).toMatchObject(tokens(css));
});
