// Runs inside the page being stamped. Reads layout only: rectangles, colours, names.
// Returns a small JSON portrait; no page text is kept except the title.
import { canvas, pen } from '../engine/canvas';
import type { Kind, Portrait, Tile } from '../engine/types';
import { namesOf } from './names';
import { scanPage } from './scan';

/** A part of the page in pixels of the page; `fs` is the size of its letters. */
interface Piece {
  t: Kind;
  x: number;
  y: number;
  w: number;
  h: number;
  c: string | null;
  n: number;
  fs: number;
}

export function readPortrait(tiles?: Tile[]): Portrait {
  const vw = innerWidth,
    vh = innerHeight,
    sy = scrollY;
  const full = Math.max(vh, Math.min(document.documentElement.scrollHeight, vh * 6));
  const cv = canvas(1, 1);
  const cx = pen(cv, true),
    memo: Record<string, { a: number; hex: string }> = {};
  const rgb = (c: string) =>
    memo[c] ||
    (memo[c] = (() => {
      cx.clearRect(0, 0, 1, 1);
      cx.fillStyle = '#000';
      cx.fillStyle = c;
      cx.fillRect(0, 0, 1, 1);
      const d = cx.getImageData(0, 0, 1, 1).data;
      return { a: d[3] / 255, hex: '#' + [0, 1, 2].map(i => d[i].toString(16).padStart(2, '0')).join('') };
    })());
  const blocks: Piece[] = [],
    colors: Record<string, number> = {},
    fonts = { serif: 0, mono: 0, sans: 0 };
  const addColor = (hex: string, w: number) => {
    colors[hex] = (colors[hex] || 0) + w;
  };
  const rootBg = [document.body, document.documentElement]
    .map(e => rgb(getComputedStyle(e).backgroundColor))
    .find(c => c.a > 0.5);
  const pageBg = rootBg ? rootBg.hex : '#ffffff';
  const area = vw * vh;
  const radius = [0, 0];
  function visit(el: Element, bg: string, cs: CSSStyleDeclaration, r: DOMRect) {
    const x = Math.max(0, r.left),
      y = r.top + sy;
    const w = Math.min(vw, r.right) - x,
      h = Math.min(full, y + r.height) - Math.max(0, y);
    // Cookie banners, chats and pop-ups are not part of the portrait.
    // A page that opened one of them may hold its whole body still, though.
    if (cs.position === 'fixed' && el !== document.body && !(r.top < 5 && r.height < 160)) return;
    if (el.getAttribute('role') === 'dialog' || el.getAttribute('aria-modal') === 'true') return;
    if (
      /cookie|consent/i.test(el.id + ' ' + (el.getAttribute('class') || '')) &&
      r.height < vh &&
      el !== document.body &&
      el !== document.documentElement
    )
      return;
    const on = w > 3 && h > 3 && y < full,
      own = rgb(cs.backgroundColor);
    if (on) {
      const tag = el.tagName,
        k = w * h;
      const media =
        /^(IMG|VIDEO|CANVAS|IFRAME|svg)$/.test(tag) || (/url\(/.test(cs.backgroundImage) && k > area * 0.02);
      const round = parseFloat(cs.borderTopLeftRadius) || 0;
      if (media && k > 1500 && !(tag === 'svg' && k > area * 0.7)) {
        blocks.push({ t: 'm', x, y, w, h, c: null, n: 1, fs: 0 });
      } else if (/gradient/.test(cs.backgroundImage) && k > area * 0.06 && k < area * 1.2) {
        blocks.push({ t: 'm', x, y, w, h, c: null, n: 1, fs: 0 });
      } else if (own.a > 0.5 && own.hex !== bg && k > 400) {
        addColor(own.hex, Math.sqrt(Math.min(1, k / area)));
        const button = k < area * 0.025 && h < 80 && (tag === 'BUTTON' || tag === 'A' || round > 3);
        if (button) {
          radius[0] += Math.min(1, round / (h / 2));
          radius[1]++;
        }
        if (button || k > area * 0.025 || (w > vw * 0.5 && h > 18))
          blocks.push({ t: button ? 'b' : 'p', x, y, w, h, c: own.hex, n: 1, fs: 0 });
      }
      let chars = 0;
      for (const n of el.childNodes) if (n instanceof Text) chars += n.data.trim().length;
      if (chars > 1) {
        const fs = parseFloat(cs.fontSize),
          col = rgb(cs.color).hex;
        const range = document.createRange();
        range.selectNodeContents(el);
        const q = range.getBoundingClientRect(),
          qx = Math.max(0, q.left),
          qw = Math.min(vw, q.right) - qx;
        if (qw > 3 && q.height > 3 && q.height < full) {
          blocks.push({
            t: fs >= 27 ? 'h' : 't',
            x: qx,
            y: q.top + sy,
            w: qw,
            h: q.height,
            c: col,
            fs,
            n: Math.max(1, Math.round(q.height / (fs * 1.35))),
          });
          addColor(col, Math.min(0.2, (chars * fs) / 40000));
          const f = cs.fontFamily.toLowerCase(),
            kind = /mono|courier|consol|menlo/.test(f)
              ? 'mono'
              : /sans|grotes|helvet|arial|inter\b|system-ui/.test(f)
                ? 'sans'
                : /serif|georgia|times|garamond|playfair|libertine|tiempos|cheltenham|headline/.test(f)
                  ? 'serif'
                  : 'sans';
          fonts[kind] += chars * (fs >= 27 ? 25 : 1);
        }
      }
      if (/^(svg|IFRAME|VIDEO|CANVAS)$/.test(tag)) return;
    }
    return own.a > 0.5 ? own.hex : bg;
  }
  scanPage(tiles, pageBg, visit);
  // Glue neighbouring lines of text into paragraphs and columns.
  const text = blocks.filter(b => b.t === 't' || b.t === 'h').sort((a, b) => a.y - b.y || a.x - b.x),
    groups: Piece[] = [];
  for (const b of text) {
    const g = groups.find(g => {
      if (g.t !== b.t) return false;
      const gy = Math.max(b.y - (g.y + g.h), g.y - (b.y + b.h)),
        gx = Math.max(b.x - (g.x + g.w), g.x - (b.x + b.w));
      return (
        gy < b.fs * 1.5 &&
        gx < 24 &&
        !(gy > 4 && Math.min(g.x + g.w, b.x + b.w) - Math.max(g.x, b.x) < Math.min(g.w, b.w) * 0.3)
      );
    });
    if (!g) {
      groups.push({ ...b });
      continue;
    }
    const x = Math.min(g.x, b.x),
      y = Math.min(g.y, b.y);
    g.w = Math.max(g.x + g.w, b.x + b.w) - x;
    const h = Math.max(g.y + g.h, b.y + b.h) - y;
    g.n = Math.max(g.n, Math.round(h / (b.fs * 1.7)));
    g.h = h;
    g.x = x;
    g.y = y;
  }
  const all = blocks.filter(b => b.t !== 't' && b.t !== 'h').concat(groups);

  const U = (v: number) => Math.round(v * 1000) / 1000;
  const importance = { m: 2.2, h: 3, b: 5, t: 1, p: 0.8 };
  const fold = all
    .filter(b => b.y < vh * 1.02 && b.y > -5)
    .map(b => ({ ...b, h: Math.min(b.h, vh * 1.05 - b.y) }))
    .filter(b => b.h > 3)
    .sort((a, b) => b.w * b.h * importance[b.t] - a.w * a.h * importance[a.t]);
  const kept: Piece[] = [];
  for (const b of fold) {
    if (kept.length >= 34) break;
    if (
      kept.some(
        k => k.t === b.t && Math.abs(k.x - b.x) + Math.abs(k.y - b.y) + Math.abs(k.w - b.w) + Math.abs(k.h - b.h) < 24,
      )
    )
      continue;
    kept.push(b);
  }
  // The whole page, cut into 20 slices: how much text, how much picture, which ground.
  const S = 20,
    sh = full / S,
    strips: Portrait['strips'] = [];
  const textArea = new Float64Array(S),
    pictureArea = new Float64Array(S),
    grounds: (string | null)[] = Array(S).fill(pageBg);
  for (const o of all) {
    const panel = o.t === 'p' && o.w > vw * 0.7;
    if (!panel && o.t !== 'm' && o.t !== 't' && o.t !== 'h') continue;
    const area = o.t === 'm' ? pictureArea : textArea,
      bottom = o.y + o.h;
    // Include both boundary strips so a panel on a midpoint wins exactly as before.
    for (let i = Math.max(0, Math.floor(o.y / sh) - 1); i < S && i * sh <= bottom; i++) {
      const a = i * sh;
      if (panel) {
        if (o.y <= a + sh / 2 && bottom >= a + sh / 2) grounds[i] = o.c;
      } else area[i] += Math.max(0, Math.min(a + sh, bottom) - Math.max(a, o.y)) * o.w;
    }
  }
  const cover = (area: number) => U(Math.min(1, area / (sh * vw)));
  for (let i = 0; i < S; i++) strips.push([cover(textArea[i]), cover(pictureArea[i]), grounds[i]]);

  const meta = (s: string) => {
    const m = document.querySelector<HTMLMetaElement>(`meta[property="${s}"],meta[name="${s}"]`);
    return m ? (m.content || '').trim() : '';
  };
  const { host, name, title } = namesOf(document.title, location, [meta('og:site_name'), meta('application-name')]);
  const theme = meta('theme-color');
  if (theme) addColor(rgb(theme).hex, 0.5);

  return {
    v: 1,
    host,
    url: location.href,
    path: location.pathname,
    name,
    title,
    vw,
    vh,
    full: U(full / vh),
    bg: pageBg,
    font: fonts.serif > fonts.sans && fonts.serif > fonts.mono ? 'serif' : fonts.mono > fonts.sans ? 'mono' : 'sans',
    round: radius[1] ? U(radius[0] / radius[1]) : 0.3,
    colors: Object.entries(colors)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 14)
      .map(([h, w]) => [h, U(w)]),
    blocks: kept.map(b => [b.t, U(b.x / vw), U(b.y / vh), U(b.w / vw), U(b.h / vh), b.c, b.n]),
    strips,
  };
}
