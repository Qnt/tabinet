import type { Item, Pack } from './groups';
import { clamp } from './layouts';
import { WIDE } from './painter';
export interface Drag {
  x: number;
  y: number;
  x0: number;
  y0: number;
  on: boolean;
  what: Item | null;
  touch: boolean;
  keys: boolean;
  held: Item[] | null;
  members?: Set<Item>;
  dx: number;
  dy: number;
  w: number;
  aim: Pack | Item | 'out' | null;
}

interface HitArea {
  order: Item[];
  hover: Item | null;
  drag: Drag | null;
  T: Float32Array;
  B: Float32Array;
  minZ: number;
}
export function hitTest(x: number, y: number, { order, hover, drag, T, B, minZ }: HitArea): Item | null {
  const test = (c: Item) => {
    const A = c === hover ? T : B,
      i = c.at,
      w = A[i + 2] / WIDE;
    return A[i + 4] > 0.3 && Math.abs(x - A[i]) < w / 2 + 2 && Math.abs(y - A[i + 1]) < w * 0.6 + 2;
  };
  for (let i = order.length - 1; i >= 0; i--) {
    const c = order[i];
    if (c.on && !drag?.members?.has(c) && c.z >= minZ && test(c)) return c;
  }
  return null;
}

export function pointerTrail() {
  const samples: [time: number, y: number][] = [];
  function add(e: PointerEvent) {
    samples.push([e.timeStamp, e.clientY]);
    while (e.timeStamp - samples[0][0] >= 90) samples.shift();
  }
  return {
    start(e: PointerEvent) {
      samples.length = 0;
      add(e);
    },
    add,
    speed(e: PointerEvent) {
      const [time, y] = samples[0];
      if (e.timeStamp - samples[samples.length - 1][0] >= 60) return 0;
      return clamp(((e.clientY - y) / Math.max(12, e.timeStamp - time)) * 1000, -4000, 4000);
    },
  };
}
