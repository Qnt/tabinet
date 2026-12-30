// Reads the visible part of a page: what stands where. Runs inside the page, changes nothing.
// Kinds: m picture, h headline, t text, b button, p panel. Coordinates are shares of the window.
import type { Kind, Tile } from '../engine/types';

export function scanPage(
  out: Tile[] | undefined,
  background: string,
  visit: (el: Element, bg: string, cs: CSSStyleDeclaration, r: DOMRect) => string | undefined,
) {
  const W = innerWidth,
    H = innerHeight,
    tiles = out ?? [],
    solid = (c: string) => c && !/^(transparent|rgba\(.*,\s*0\))$/.test(c);
  // What another element covers is not on the screen, so it is not part of the picture.
  const hidden = (el: Element, x: number, y: number) => {
    let top = document.elementFromPoint(x, y);
    while (top?.shadowRoot) {
      const t = top.shadowRoot.elementFromPoint(x, y);
      if (!t || t === top) break;
      top = t;
    }
    return top && !top.contains(el) && !el.contains(top) && !/^(none)$/.test(getComputedStyle(el).pointerEvents);
  };
  const add = (k: Kind, r: DOMRect, el?: Element) => {
    const x = Math.max(0, r.left),
      y = Math.max(0, r.top),
      w = Math.min(W, r.right) - x,
      h = Math.min(H, r.bottom) - y;
    if (w > 6 && h > 6 && tiles.length < 900 && !(el && k !== 'p' && hidden(el, x + w / 2, y + h / 2)))
      tiles.push(
        [k, x / W, y / H, w / W, h / H].map(v => (typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : v)) as Tile,
      );
  };
  const scan = (el: Element, s: CSSStyleDeclaration, r: DOMRect) => {
    const on = r.bottom > 0 && r.top < H && r.right > 0 && r.left < W,
      tag = el.tagName.toLowerCase();
    if (on && r.width > 6 && r.height > 6) {
      if (/^(img|video|canvas|svg|iframe|picture)$/.test(tag)) {
        add(r.width * r.height < 1600 ? 'b' : 'm', r, el);
        return;
      }
      const fill = solid(s.backgroundColor),
        pic = /url\(/.test(s.backgroundImage);
      if (pic && r.width * r.height > 6000) add('m', r, el);
      else if (
        (tag === 'button' || tag === 'a' || tag === 'input' || el.getAttribute('role') === 'button') &&
        fill &&
        r.width < W * 0.4 &&
        r.height < 110
      ) {
        add('b', r, el);
        return;
      } else if (fill && r.width * r.height < W * H * 0.8) add('p', r);
      for (const n of el.childNodes)
        if (n instanceof Text && n.data.trim().length > 1) {
          const g = document.createRange();
          g.selectNodeContents(n);
          const big = parseFloat(s.fontSize) >= 27;
          for (const q of [...g.getClientRects()].slice(0, 40)) add(big ? 'h' : 't', q, el);
        }
    }
    return true;
  };
  // Separate budgets and pruning rules, shared style and geometry reads.
  let scanned = 0,
    visited = 0;
  function walk(el: Element, visible: boolean, bg?: string) {
    visible = visible && tiles.length < 900 && ++scanned <= 9000;
    if (bg !== undefined && (++visited > 9000 || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|DIALOG|HEAD)$/.test(el.tagName)))
      bg = undefined;
    if (!visible && bg === undefined) return;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < 0.05) return;
    const r = el.getBoundingClientRect();
    const children = visible && !!scan(el, cs, r);
    const next = bg === undefined ? undefined : visit(el, bg, cs, r);
    if (!children && next === undefined) return;
    // Of what stands inside a component only the parts that it gives a place to are on the screen.
    for (const child of el.children) walk(child, children, el.shadowRoot && !child.assignedSlot ? undefined : next);
    if (el.shadowRoot) for (const child of el.shadowRoot.children) walk(child, children, next);
  }
  if (document.body) walk(document.body, !!out, background);
}
