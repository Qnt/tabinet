// Each byte pair has exactly one answer. Use the same clamped rounding as ImageData,
// including ties and the original zero-alpha rule.
let table: Uint8ClampedArray | undefined;
function colors() {
  const values = new Uint8ClampedArray(256 * 256);
  for (let a = 0; a < 256; a++) for (let c = 0; c < 256; c++) values[a * 256 + c] = (c * 255) / (a || 1);
  return values;
}

/** WebGL rows start at the bottom and store premultiplied RGB. */
export function readback(px: Uint8Array, { data, width, height }: ImageData) {
  const color = (table ??= colors()),
    row = width * 4;
  for (let y = 0; y < height; y++) {
    const end = (y + 1) * row;
    for (let i = (height - 1 - y) * row, j = y * row; j < end; i += 4, j += 4) {
      const a = px[i + 3] << 8;
      data[j] = color[a + px[i]];
      data[j + 1] = color[a + px[i + 1]];
      data[j + 2] = color[a + px[i + 2]];
      data[j + 3] = px[i + 3];
    }
  }
}
