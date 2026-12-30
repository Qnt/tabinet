import { expect, test } from 'bun:test';
import { pack, unpack } from '../../playground/compact/portrait';
import deck from '../../playground/hub/deck.json';
import sites from '../../playground/hub/portraits.json';
import { roll } from '../../src/engine/cards';
import type { Portrait, Style } from '../../src/engine/types';

test('compact portraits preserve the selected palette and decode from bytes and page identity alone', () => {
  for (const d of deck) {
    const p = sites[d.art] as unknown as Portrait;
    const { colors } = roll(p, d.seed, { style: d.style as Style });
    const { host, path, url, name, title } = p;
    for (const size of [32, 48, 64] as const) {
      const data = pack(p, colors, size);
      expect(data.length).toBe(size);
      const decoded = unpack(data, { host, path, url, name, title });
      expect(decoded.colors).toEqual(colors);
      expect(decoded.portrait.strips.length).toBe(20);
      expect(decoded.portrait.blocks.length).toBeLessThanOrEqual(9);
      expect(decoded).toEqual(unpack(pack(p, colors, size), p));
    }
  }
});
