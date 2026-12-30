import { expect, test } from 'bun:test';
import { readback } from '../../src/card/readback';

test('snapshot rows and every color/alpha pair match the original division', () => {
  const px = new Uint8Array(256 * 256 * 4),
    expected = new Uint8ClampedArray(px.length),
    data = new Uint8ClampedArray(px.length);
  for (let a = 0; a < 256; a++)
    for (let c = 0; c < 256; c++) {
      const i = (a * 256 + c) * 4,
        j = ((255 - a) * 256 + c) * 4;
      px.set([c, 255 - c, c ^ a, a], i);
      for (let k = 0; k < 3; k++) expected[j + k] = (px[i + k] * 255) / (a || 1);
      expected[j + 3] = a;
    }
  readback(px, { width: 256, height: 256, data } as ImageData);
  expect(data).toEqual(expected);
});
