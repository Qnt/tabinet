import type { Item } from './groups';
import type { Drag } from './interaction';
import { clamp } from './layouts';
export const F = 5; // x, y, width, turn, opacity
/** How far a card leans to the pointer. */
const TILT = 0.17;
interface Motion {
  order: Item[];
  X: Float32Array;
  V: Float32Array;
  T: Float32Array;
  gentle: number;
  drag: Drag | null;
  open: Item | null;
  hover: Item | null;
  pointer: { in: boolean; x: number; y: number };
  calm: boolean;
}
// Every spring stops exactly at its goal without passing it.
export function springs(
  dt: number,
  now: number,
  { order, X, V, T, gentle, drag, open, hover, pointer, calm }: Motion,
  active: Item[],
) {
  // After a layout pass, compact the list in place. Keep pointer and drag targets
  // even at rest, since their next input can change the goal without a layout.
  let moving = false,
    count = 0;
  const n = Math.ceil(dt / 0.009),
    t = dt / n,
    hand = drag?.members,
    follow = !!hover && !drag && !open && pointer.in && !calm;
  for (const c of order) {
    let unsettled = false;
    const held = !!hand && hand.has(c),
      w = held ? 34 : now < gentle ? 15 : 22;
    for (let k = 0; k < F; k++) {
      const j = c.at + k;
      if (X[j] === T[j] && !V[j]) continue;
      if (calm || (held && k < 2)) {
        X[j] = T[j];
        V[j] = 0;
        continue;
      }
      let x = X[j],
        v = V[j];
      for (let q = 0; q < n; q++) {
        v += ((T[j] - x) * w * w - 2 * w * v) * t;
        x += v * t;
      }
      const near = k < 3 ? 0.06 : 0.001;
      if (Math.abs(T[j] - x) < near && Math.abs(v) < near * 12) {
        x = T[j];
        v = 0;
      } else unsettled = moving = true;
      X[j] = x;
      V[j] = v;
    }
    // Only the card under the pointer leans to it. A folder stays still: its front is what answers.
    const target = c === hover && !c.pack;
    if (unsettled || held || target || c.lean[0] || c.lean[1]) active[count++] = c;
    const over = follow && target;
    if (!over && !c.lean[0] && !c.lean[1]) continue;
    for (let k = 0; k < 2; k++) {
      const to = !over
          ? 0
          : k
            ? clamp((pointer.y - X[c.at + 1]) / X[c.at + 2], -0.6, 0.6) * TILT
            : clamp((pointer.x - X[c.at]) / X[c.at + 2], -0.5, 0.5) * TILT,
        d = to - c.lean[k];
      if (!d) continue;
      c.lean[k] = Math.abs(d) < 0.0004 ? to : c.lean[k] + d * (1 - Math.exp(-dt * (open ? 24 : 11)));
      moving = true;
    }
  }
  active.length = count;
  return moving;
}
