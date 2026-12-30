import { roll, STYLES } from '../../src/engine/cards';
import * as Objects from '../../src/engine/objects';
import type { Portrait } from '../../src/engine/types';
export function designs(p: Portrait) {
  if (!Objects.init()) throw Error('WebGL unavailable');
  const c = document.createElement('canvas');
  c.width = 420;
  c.height = 500;
  return Object.fromEntries(
    STYLES.map(([style]) => {
      const o = Objects.make(p, roll(p, 7, { style }));
      if (!Objects.draw(o, c, [0.14, -0.22])) throw Error(style);
      Objects.free(o);
      return [style, c.toDataURL()];
    }),
  );
}
