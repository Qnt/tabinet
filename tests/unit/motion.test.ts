import { expect, test } from 'bun:test';
import type { Item } from '../../src/hub/groups';
import { F, springs } from '../../src/hub/motion';

test('a compact spring list matches a full pass through motion, rest and pointer changes', () => {
  function scene() {
    const order = Array.from({ length: 20 }, (_, i) => ({ at: i * F, lean: [0, 0] }) as Item);
    const T = new Float32Array(order.length * F);
    for (const c of order) T[c.at + 2] = 140;
    const X = T.slice();
    T[0] = 200;
    T[7 * F + 4] = 1;
    return {
      order,
      X,
      T,
      V: new Float32Array(T.length),
      gentle: 250,
      drag: null,
      open: null,
      hover: order[5] as Item | null,
      pointer: { x: 25, y: 35, in: true },
      calm: false,
    };
  }
  const full = scene(),
    compact = scene(),
    active: Item[] = [],
    scratch: Item[] = [];
  for (let i = 0; i < 300; i++) {
    for (const scene of [full, compact]) {
      if (i === 100) scene.pointer.x = -30;
      if (i === 160) scene.hover = null;
      if (i === 220) scene.T[3 * F] = 50;
    }
    const dt = i % 2 ? 1 / 60 : 1 / 120;
    const moving = springs(dt, i * 12, full, scratch);
    const order = i === 0 || i === 220 ? compact.order : active;
    expect(springs(dt, i * 12, { ...compact, order }, active)).toBe(moving);
    expect(compact.X).toEqual(full.X);
    expect(compact.V).toEqual(full.V);
    expect(compact.order[5].lean).toEqual(full.order[5].lean);
    if (i === 99) expect(active).toEqual([compact.order[5]]);
  }
  expect(active).toHaveLength(0);
});
