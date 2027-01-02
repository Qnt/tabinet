// What a card answers when it is pressed. It does nothing: the body gives way under the finger and springs back,
// and the material does what such a thing would do. The picture of it is `press` in stage-shaders.ts.
import type { Style } from '../engine/types';

interface Feel {
  /** The number of the material in the shader, `uSkin`. */
  skin: number;
  /** How much smaller the card gets under the finger. */
  sink: number;
  /** How far it leans, in radians, when it is pressed at its edge. */
  lean: number;
  /** How quickly it springs, radians a second. */
  pace: number;
  /** Below 1 it swings on: metal hums, gum wobbles. */
  damp: number;
  /** Seconds until nothing of the answer is left to see. */
  last: number;
}
export const FEEL: Record<Style, Feel> = {
  engraving: { skin: 0, sink: 0.022, lean: 0.07, pace: 26, damp: 0.55, last: 1 },
  pearl: { skin: 1, sink: 0.016, lean: 0.05, pace: 20, damp: 0.8, last: 1.5 },
  tile: { skin: 2, sink: 0.014, lean: 0.045, pace: 40, damp: 0.7, last: 1 },
  patch: { skin: 3, sink: 0.04, lean: 0.06, pace: 14, damp: 0.75, last: 1.1 },
  enamel: { skin: 4, sink: 0.012, lean: 0.07, pace: 46, damp: 0.2, last: 0.9 },
  foil: { skin: 5, sink: 0.02, lean: 0.09, pace: 24, damp: 0.35, last: 1.3 },
  water: { skin: 6, sink: 0.02, lean: 0.05, pace: 16, damp: 0.8, last: 2.2 },
  receipt: { skin: 7, sink: 0.02, lean: 0.1, pace: 18, damp: 0.4, last: 2.2 },
  glass: { skin: 8, sink: 0.012, lean: 0.035, pace: 44, damp: 0.9, last: 1.1 },
  screen: { skin: 9, sink: 0.014, lean: 0.045, pace: 34, damp: 0.6, last: 0.9 },
  insert: { skin: 10, sink: 0.035, lean: 0.07, pace: 20, damp: 0.2, last: 1.3 },
  board: { skin: 11, sink: 0.012, lean: 0.06, pace: 42, damp: 0.4, last: 1.1 },
  graffiti: { skin: 12, sink: 0.008, lean: 0.02, pace: 50, damp: 0.8, last: 1.8 },
  neon: { skin: 13, sink: 0.014, lean: 0.05, pace: 30, damp: 0.35, last: 0.9 },
};
/** With reduced motion nothing moves: only a soft light under the finger. */
const CALM: Feel = { skin: -1, sink: 0, lean: 0, pace: 22, damp: 1, last: 0.4 };
export const feel = (style: Style, calm: boolean) => (calm ? CALM : FEEL[style]);

interface Tap {
  x: number;
  y: number;
  /** How deep it is, about 1 while the finger holds it. */
  deep: number;
  speed: number;
  /** Seconds since the finger came. */
  age: number;
  held: boolean;
  /** The material answers too, not only the body. */
  seen: boolean;
}
/** So many presses can be seen at once; the shader counts on it. */
export const TAPS = 3;
const SHORTEST = 0.09, // a quick tap still goes down before it comes up
  STEP = 1 / 240;

export function createPress() {
  let taps: Tap[] = [];
  const sent = new Float32Array(TAPS * 4);
  const up = () => {
    for (const t of taps) t.held = false;
  };
  return {
    /** `x`, `y`: in card units from the middle, up is positive. */
    down(x: number, y: number, seen: boolean) {
      up();
      if (taps.length === TAPS) taps.shift();
      taps.push({ x, y, deep: 0, speed: 0, age: 0, held: true, seen });
    },
    up,
    /** Nothing is pressed any more, at once. */
    clear() {
      taps = [];
    },
    /** The picture has become another one: the body goes on, the material does not. */
    blind() {
      for (const t of taps) t.seen = false;
    },
    /** True while anything still moves. */
    step(dt: number, { pace, damp, last }: Feel): boolean {
      let moving = false;
      for (const t of taps) {
        for (let left = dt; left > 1e-6; left -= STEP) {
          const d = Math.min(left, STEP),
            goal = t.held || t.age < SHORTEST ? 1 : 0;
          t.speed += (pace * pace * (goal - t.deep) - 2 * damp * pace * t.speed) * d;
          t.deep += t.speed * d;
          t.age += d;
        }
        const goal = t.held ? 1 : 0;
        if (t.age < last || Math.abs(t.deep - goal) > 0.003 || Math.abs(t.speed) > 0.03) moving = true;
        else if (t.held) [t.deep, t.speed] = [1, 0];
      }
      taps = taps.filter(t => t.held || t.age < last || Math.abs(t.deep) > 0.003 || Math.abs(t.speed) > 0.03);
      return moving;
    },
    /** How the body gives way: smaller, and away from the eye on the side of the finger. */
    body({ sink, lean }: Feel) {
      let size = 0,
        x = 0,
        y = 0;
      for (const t of taps) {
        size += t.deep * sink;
        x += (t.deep * lean * t.x) / 0.5;
        y += (t.deep * lean * t.y) / 0.6;
      }
      return { size, x, y };
    },
    /** For the shader: place, depth and age of every press; an age below zero is no press. */
    sent() {
      for (let i = 0; i < TAPS; i++) {
        const t = taps[i];
        sent.set(t?.seen ? [t.x, t.y, t.deep, t.age] : [0, 0, 0, -1], i * 4);
      }
      return sent;
    },
    get seen() {
      return taps.some(t => t.seen);
    },
  };
}
