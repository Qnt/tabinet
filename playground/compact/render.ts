import { roll, STYLES } from '../../src/engine/cards';
import * as Objects from '../../src/engine/objects';
import type { Portrait, Style } from '../../src/engine/types';
import deck from '../hub/deck.json';
import sites from '../hub/portraits.json';
import { pack, unpack } from './portrait';

export function render(art: number, material?: Style) {
  const d = deck[art],
    p = sites[art] as unknown as Portrait,
    style = material ?? (d.style as Style);
  const card = roll(p, d.seed, { style });
  if (!Objects.init()) throw Error('WebGL unavailable');
  const c = document.createElement('canvas');
  c.width = 504;
  c.height = 600;
  const images = ([0, 32, 48, 64] as const).map(size => {
    const decoded = size ? unpack(pack(p, card.colors, size), p) : { portrait: p, colors: card.colors };
    const o = Objects.make(decoded.portrait, { ...card, colors: decoded.colors });
    try {
      if (!Objects.draw(o, c, [0, 0])) throw Error(style);
      return c.toDataURL('image/webp', 0.94);
    } finally {
      Objects.free(o);
    }
  });
  return {
    host: d.host,
    style: STYLES.find(s => s[0] === style)?.[1],
    seed: d.seed,
    bytes: new TextEncoder().encode(JSON.stringify(p)).length,
    images,
  };
}
