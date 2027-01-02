// Colors as the eye sorts them: lightness 0 to 1, chroma 0 to about 0.37 and hue in degrees.
export type Lch = readonly [l: number, c: number, h: number];
type Three = readonly [number, number, number];

const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4),
  curved = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

/** Red, green and blue, 0 to 1. */
export const rgb = (hex: string): Three => {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
const hexOf = (c: Three) =>
  `#${c
    .map(v =>
      Math.round(Math.min(1, Math.max(0, v)) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;

export function toLch(hex: string): Lch {
  const [r, g, b] = rgb(hex).map(linear),
    l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b),
    m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b),
    s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b),
    A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    Math.hypot(A, B),
    ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360,
  ];
}
function light([L, C, H]: Lch): Three {
  const a = C * Math.cos((H * Math.PI) / 180),
    b = C * Math.sin((H * Math.PI) / 180),
    l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3,
    m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3,
    s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}
/** A screen can't show every color: then it gets less chroma, never another hue or lightness. */
export function toHex([l, c, h]: Lch): string {
  const fits = (k: number) => light([l, k, h]).every(v => v > -0.0005 && v < 1.0005);
  let low = 0,
    high = c;
  if (fits(c)) low = c;
  else
    for (let i = 0; i < 14; i++) {
      const k = (low + high) / 2;
      if (fits(k)) low = k;
      else high = k;
    }
  const [r, g, b] = light([l, low, h]).map(v => curved(Math.max(0, v)));
  return hexOf([r, g, b]);
}
/** `k` of the way from one color to the other. */
export function blend(from: string, to: string, k: number): string {
  const a = rgb(from),
    b = rgb(to);
  return hexOf([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]);
}
/** From 1 to 21, as WCAG counts it. */
export function contrast(a: string, b: string): number {
  const [x, y] = [a, b].map(hex => {
    const [r, g, b] = rgb(hex).map(linear);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05;
  });
  return Math.max(x, y) / Math.min(x, y);
}
/** How far two colors are from each other for the eye: a step that can just be seen is about 0.02. */
export function apart(a: string, b: string): number {
  const [x, y] = [a, b].map(hex => {
    const [l, c, h] = toLch(hex);
    return [l, c * Math.cos((h * Math.PI) / 180), c * Math.sin((h * Math.PI) / 180)];
  });
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}
