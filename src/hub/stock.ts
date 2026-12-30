// One seamless square of laid paper for the folder back, its tab and the opened sheet.
export const STOCK = 360;
const SIDE = STOCK * 2;

function smooth(t: number) {
  return t * t * (3 - 2 * t);
}

/** Make the relief in idle slices. Transparent areas let the folder's own dye show through. */
export function* makeStock(): Generator<undefined, ImageData> {
  let seed = 7;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  // Each cell size divides the tile evenly. Interpolate back to the first row and column at the edges.
  function field(width: number, height = width) {
    const cols = SIDE / width,
      rows = SIDE / height,
      values = Float32Array.from({ length: cols * rows }, () => random() - 0.5);
    return (x: number, y: number) => {
      const i = Math.floor(x / width),
        j = Math.floor(y / height),
        u = smooth(x / width - i),
        v = smooth(y / height - j),
        next = (i + 1) % cols,
        a = j * cols,
        b = ((j + 1) % rows) * cols;
      return (
        (values[a + i] * (1 - u) + values[a + next] * u) * (1 - v) +
        (values[b + i] * (1 - u) + values[b + next] * u) * v
      );
    };
  }
  const fine = field(3),
    cloud = field(24);
  yield;
  // Keep the pattern of the laid lines independent of the pulp grain.
  seed = 1280373432;
  const streak = field(36, 2),
    wave = field(60, 12),
    image = new ImageData(SIDE, SIDE),
    { data } = image;
  for (let y = 0; y < SIDE; y++) {
    if (y % 36 === 0) yield;
    for (let x = 0; x < SIDE; x++) {
      // The wire mold leaves a shallow rib every 4 CSS pixels and a vertical chain line every 60.
      const phase = ((y + wave(x, y) * 1.6) * Math.PI) / 4,
        rib = 15 * Math.sin(phase) + 5 * Math.sin(phase * 2),
        light =
          rib + streak(x, y) * 13 + fine(x, y) * 16 + (random() - 0.5) * 21 + cloud(x, y) * 7 - (x % 120 < 3 ? 13 : 0),
        at = (y * SIDE + x) * 4;
      if (light > 0) data[at] = data[at + 1] = data[at + 2] = 255;
      data[at + 3] = Math.abs(light);
    }
  }
  return image;
}
