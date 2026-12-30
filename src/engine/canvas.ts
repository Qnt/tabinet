export type Pen = CanvasRenderingContext2D;

export function canvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/** The 2D context of a canvas; `read` is for canvases whose pixels are fetched often. */
export function pen(c: HTMLCanvasElement, read = false): Pen {
  const x = c.getContext('2d', read ? { willReadFrequently: true } : undefined);
  if (!x) throw new Error('No 2D canvas');
  return x;
}
