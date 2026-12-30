import { canvas, pen } from '../engine/canvas';
import type { Block, Portrait, Weighted } from '../engine/types';

// Reads colours from a screenshot of the page: the overall palette and the colour of each picture.
export function readPixels(p: Portrait, img: ImageBitmap | HTMLImageElement | HTMLCanvasElement): Portrait {
  const W = 160,
    H = Math.round((W * p.vh) / p.vw),
    c = canvas(W, H);
  const x = pen(c, true);
  x.drawImage(img, 0, 0, W, H);
  const d = x.getImageData(0, 0, W, H).data;
  // Reuse the same 12-bit histogram for the whole page and each picture.
  const bins = new Uint32Array(4096 * 4),
    keys = new Uint16Array(4096);
  const top = (x0: number, y0: number, w: number, h: number, n: number): Weighted[] => {
    let used = 0,
      total = 0;
    for (let j = Math.max(0, y0 | 0); j < Math.min(H, y0 + h); j++)
      for (let i = Math.max(0, x0 | 0); i < Math.min(W, x0 + w); i++) {
        const k = (j * W + i) * 4,
          key = ((d[k] >> 4) << 8) | ((d[k + 1] >> 4) << 4) | (d[k + 2] >> 4);
        const at = key * 4;
        if (!bins[at]++) keys[used++] = at;
        bins[at + 1] += d[k];
        bins[at + 2] += d[k + 1];
        bins[at + 3] += d[k + 2];
      }
    const hex = (e: number) =>
      '#' +
      [1, 2, 3]
        .map(q =>
          Math.round(bins[e + q] / bins[e])
            .toString(16)
            .padStart(2, '0'),
        )
        .join('');
    // Keep only the winners. Equal scores retain the original colour-key order.
    const common: number[] = [],
      vivid: number[] = [],
      scores: number[] = [];
    const all = keys.subarray(0, used).sort();
    for (const e of all) {
      const count = bins[e],
        r = bins[e + 1],
        g = bins[e + 2],
        b = bins[e + 3];
      total += count;
      let at = common.length;
      while (at && bins[common[at - 1]] < count) at--;
      if (at < n) {
        common.splice(at, 0, e);
        if (common.length > n) common.pop();
      }
      if (count <= 2) continue;
      const score = (Math.max(r, g, b) / count - Math.min(r, g, b) / count) * Math.sqrt(count);
      at = scores.length;
      while (at && scores[at - 1] < score) at--;
      if (at < n) {
        scores.splice(at, 0, score);
        vivid.splice(at, 0, e);
        if (scores.length > n) {
          scores.pop();
          vivid.pop();
        }
      }
    }
    const result = [...new Set([...common, ...vivid])].map(
      (e): Weighted => [hex(e), Math.round((bins[e] / total) * 1000) / 1000],
    );
    for (const e of all) bins[e] = bins[e + 1] = bins[e + 2] = bins[e + 3] = 0;
    return result;
  };
  const out = { ...p, pix: top(0, 0, W, H, 9) };
  out.blocks = p.blocks.map((b): Block => {
    if (b[0] !== 'm') return b;
    const t = top(b[1] * W, b[2] * H, b[3] * W, b[4] * H, 1);
    return t.length ? [b[0], b[1], b[2], b[3], b[4], t[t.length - 1][0], b[6]] : b;
  });
  return out;
}
