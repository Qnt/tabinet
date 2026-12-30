// The gallery of designs. Every material holds one card of the chosen site; a click opens it large with its settings.
import '../../src/hub/fonts.css';
import './gallery.css';
import * as Cards from '../../src/engine/cards';
import * as Objects from '../../src/engine/objects';
import type { Card, Keep, Portrait, Style, Value, Vec2 } from '../../src/engine/types';
import portraits from '../samples.json';

const SITES = portraits as unknown as Portrait[],
  { STYLES } = Cards;
for (const p of SITES) p.url ??= `https://${p.host}${p.path}`;
const ABOUT: Record<Style, string> = {
  engraving:
    'A classic postage stamp. Lines are thicker where the page is denser, and the value is the number of blocks on it.',
  pearl: 'Shell flowers in dark lacquer. The denser the page, the thicker the gold dust.',
  tile: 'Glazed tiles, each a slightly different shade. The blocks of the page are laid out in color.',
  patch: 'A cross-stitch patch: pictures become flowers, paragraphs patterns, headings diamonds.',
  enamel: 'Carved metal under clear enamel. The sun stands where the main picture is.',
  foil: 'Engraving over holographic foil. The circles spread from the pictures on the page.',
  water:
    'Mountains painted in the colors of the site. The ridges follow the page from top to bottom, and the highest peak stands where the largest picture is.',
  receipt:
    'A receipt for everything on the page: how many pictures, lines and buttons, and how much space they take. The QR code opens the page.',
  glass: 'The page glows behind a wall of glass blocks. Tilt the card and the light moves inside the glass.',
  screen:
    'The page as terrain on an old monitor: the denser the place, the higher the hill. The bars show density from top to bottom.',
  insert:
    'A bubble gum insert, made vertical. The car wears the color of the site, and its numbers come from the area, items and length of the page.',
  board:
    'A printed circuit board. The main picture is the processor, paragraphs are chips, headings connectors, buttons lamps.',
  graffiti:
    'The name sprayed on a piece of a wall. Pictures on the page are patches of older paint, and the address is the signature.',
  neon: 'A neon sign. The name is thick colored glass with a burning tube inside, and the frame burns in the second color of the site. The number of lines comes from the headings of the page.',
};
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const dialog = $<HTMLDialogElement>('big'),
  still = matchMedia('(prefers-reduced-motion: reduce)');

/** A canvas, the object in it, where it is tilted now and where it wants to be. */
interface Place {
  cv: HTMLCanvasElement;
  card: Card;
  obj: Objects.CardObject | null;
  at: Vec2;
  to: Vec2 | null;
  seen: boolean;
  dirty: boolean;
  /** Being made ready. */
  busy: Objects.CardObject | null;
  bad: boolean;
  /** Number of the resting pose. */
  k: number;
}
/** `fixed` are the details a person has set by hand. */
interface View extends Place {
  style: Style;
  fixed: Keep;
}
let site = SITES.find(s => s.name === 'NASA') || SITES[0],
  open = 0,
  ok = false;
try {
  ok = Objects.init();
} catch (e) {
  console.error(e);
}
$('notice').hidden = ok;

const dice = () => 1 + Math.floor(Math.random() * 1e6),
  // Resting pose, a little different for every card.
  pose = (v: Place): Vec2 => (still.matches ? [0.12, 0.1] : [Math.sin(v.k * 1.3 + 0.4) * 0.3, Math.cos(v.k) * 0.2]),
  place = (cv: HTMLCanvasElement, style: Style, k: number): Place => ({
    cv,
    card: Cards.roll(site, 0, { style }),
    obj: null,
    at: [0, 0],
    to: null,
    seen: false,
    dirty: true,
    busy: null,
    bad: false,
    k,
  });
function button(text: string, run: () => void, className = '') {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = text;
  b.className = className;
  b.addEventListener('click', run);
  return b;
}
const views: View[] = STYLES.map(([style, title], i) => {
  const box = document.createElement('section'),
    cv = document.createElement('canvas'),
    pic = button('', () => show(i), 'pic'),
    h = document.createElement('h2'),
    p = document.createElement('p'),
    v: View = { ...place(cv, style, i), style, fixed: {} };
  box.className = `spot g-${style}`;
  pic.setAttribute('aria-label', `${title}, open and edit`);
  pic.append(cv);
  h.textContent = title;
  p.textContent = ABOUT[style];
  box.append(
    pic,
    h,
    p,
    button('Shuffle', () => reroll(v), 'dice'),
  );
  $('sheet').append(box);
  feel(v, pic);
  v.at = pose(v);
  return v;
});
const big = { ...place($<HTMLCanvasElement>('bigpic'), STYLES[0][0], 2), until: 0, next: false };
feel(big, $('stage'));

function feel(v: Place, el: HTMLElement) {
  const side = (u: number) => Math.max(-1, Math.min(1, u * 2 - 1));
  el.addEventListener('pointermove', e => {
    const r = v.cv.getBoundingClientRect();
    v.to = [side((e.clientX - r.left) / r.width), -side((e.clientY - r.top) / r.height)];
    wake();
  });
  el.addEventListener('pointerleave', () => {
    v.to = null;
    wake();
  });
}
const watch = new IntersectionObserver(
  list => {
    for (const e of list) for (const v of views) if (v.cv === e.target) v.seen = e.isIntersecting;
    wake();
  },
  { rootMargin: '300px' },
);
for (const v of views) watch.observe(v.cv);

// ---------- drawing ----------
// A card on the sheet is drawn once and then costs nothing; only the card under the pointer is live.
// A slow computer gets fewer pixels instead of fewer frames.
let sharp = 1,
  slow = 0,
  last = 0,
  running = false;
function fit(v: Place) {
  const w = Math.round(v.cv.clientWidth * Math.min(devicePixelRatio || 1, 2) * sharp);
  if (w <= 10 || v.cv.width === w) return;
  v.cv.width = w;
  v.cv.height = Math.round((w * Objects.H) / Objects.W);
  v.dirty = true;
}
// The page turns the canvas and tells the engine where the eye is, so that thickness, holes and relief agree with the turn.
const LEAN = 0.32, // radians at the edge of the card
  FAR = 1.6; // from the eye to the card, in widths of the canvas
function paint(v: Place) {
  if (!v.obj) return;
  const a = -v.at[1] * LEAN,
    b = v.at[0] * LEAN,
    far = FAR * Objects.W;
  v.dirty = !Objects.draw(v.obj, v.cv, [Objects.glow(v.at[0]), Objects.glow(v.at[1])], true, [
    -Math.cos(a) * Math.sin(b) * far,
    Math.sin(a) * far,
    Math.cos(a) * Math.cos(b) * far,
  ]);
  v.cv.style.transform = `perspective(${Math.round(v.cv.clientWidth * FAR)}px) rotateY(${b.toFixed(4)}rad) rotateX(${(-a).toFixed(4)}rad)`;
}
// A card is made ready in small pieces between frames; until then its place keeps what it showed before.
async function ripen(v: Place, o: Objects.CardObject) {
  if (v.busy === o) return;
  v.busy = o;
  try {
    const done = await Objects.prepare(o, v.cv.width, v.cv.height);
    if (v.busy !== o) return;
    v.busy = null;
    if (!done) {
      if (v.obj === o) setTimeout(wake, 300);
      return;
    }
    paint(v);
    if (v === big && big.next) {
      big.next = false;
      put();
    }
    wake();
  } catch (e) {
    v.busy = null;
    v.bad = true;
    console.error(v.card.style, e);
  }
}
function drop(v: Place) {
  if (v.obj) Objects.free(v.obj);
  v.obj = null;
}
function take(v: Place) {
  drop(v);
  v.obj = Objects.make(site, v.card);
  v.dirty = true;
}
const asked = new Set<Style>(),
  ready = new Set<Style>();
function warm(style: Style) {
  if (asked.has(style)) return;
  asked.add(style);
  Objects.warm(style).then(() => {
    ready.add(style);
    wake();
  });
}
function wake() {
  if (running) return;
  running = true;
  last = 0;
  requestAnimationFrame(frame);
}
// Runs only while something moves or waits to be drawn.
function frame(now: number) {
  const gap = last ? now - last : 40;
  if (gap < 14) {
    requestAnimationFrame(frame);
    return;
  }
  last = now;
  let busy = false;
  if (gap <= 300) slow = gap > 55 ? slow + 1 : Math.max(0, slow - 0.25);
  if (slow > 14 && sharp > 0.45) {
    sharp *= 0.8;
    slow = 0;
  }
  // Objects are made when they come into sight, one per frame, after their shaders are ready.
  if (ok && !dialog.open) {
    const waiting = views.filter(v => v.seen && !v.obj && !v.bad),
      v = waiting.find(v => ready.has(v.style));
    for (const w of waiting) warm(w.style);
    if (v) {
      take(v);
      busy = true;
    }
  }
  for (const v of dialog.open ? [big] : views) {
    if (!v.seen || !v.obj || v.bad) continue;
    fit(v);
    const sway = v === big && !still.matches && now < big.until,
      to = v.to || (sway ? [Math.sin(now / 2600 + 2.6) * 0.32, Math.cos(now / 3400 + 2) * 0.22] : pose(v)),
      k = 1 - (1 - (v.to ? 0.16 : 0.06)) ** (gap / 16.7),
      x = v.at[0] + (to[0] - v.at[0]) * k,
      y = v.at[1] + (to[1] - v.at[1]) * k,
      moves = sway || Math.abs(x - v.at[0]) + Math.abs(y - v.at[1]) > 0.0004;
    if (!v.dirty && !moves) {
      if (v !== big && !v.to) Objects.rest(v.obj);
      continue;
    }
    if (!Objects.has(v.obj, v.cv.width, v.cv.height)) {
      ripen(v, v.obj);
      continue;
    }
    busy = true;
    if (moves) v.at = [x, y];
    paint(v);
  }
  if (busy) requestAnimationFrame(frame);
  else running = false;
}

// ---------- choosing and changing ----------
function build(seed = () => 0) {
  [...$('sites').children].forEach((b, i) => b.setAttribute('aria-pressed', String(SITES[i] === site)));
  for (const v of views) {
    v.fixed = {};
    v.card = Cards.roll(site, seed(), { style: v.style });
    drop(v);
  }
  wake();
}
function replace(v: View, card: Card) {
  v.card = card;
  drop(v);
  wake();
  if (!dialog.open) return;
  put();
  panel();
}
const reroll = (v: View) => replace(v, Cards.roll(site, dice(), { ...v.fixed, style: v.style }));
// While a card is being made ready, the newest change waits for it, so that a slider shows steps on a slow computer too.
function put(fresh = false) {
  if (big.busy && !fresh) {
    big.next = true;
    return;
  }
  big.busy = null;
  big.next = false;
  big.card = views[open].card;
  if (!ok) return;
  take(big);
  big.until = performance.now() + 7000;
  wake();
}
let waiting = 0;
function change(key: string, value: Value) {
  const v = views[open];
  v.card = Cards.set(v.card, key, value);
  v.fixed[key] = value;
  drop(v);
  if (waiting) return;
  waiting = requestAnimationFrame(() => {
    waiting = 0;
    put();
  });
}
// The panel is built from the list of controls that the engine gives for this material.
function panel() {
  const v = views[open],
    colours = document.createElement('div'),
    rows: HTMLElement[] = [];
  colours.className = 'colours';
  for (const c of Cards.controls(v.style)) {
    const now = Cards.get(v.card, c.key);
    if (c.type === 'choice') {
      const set = document.createElement('fieldset'),
        title = document.createElement('legend'),
        options = c.options.map(([value, label]) => {
          const b = button(label, () => {
            change(c.key, value);
            for (const o of options) o.setAttribute('aria-pressed', String(o === b));
          });
          b.setAttribute('aria-pressed', String(value === now));
          return b;
        });
      title.textContent = c.label;
      set.append(title, ...options);
      rows.push(set);
      continue;
    }
    const row = document.createElement('div'),
      label = document.createElement('label'),
      input = document.createElement('input');
    row.className = 'ctl ' + c.type;
    label.htmlFor = input.id = 'c-' + c.key.replace('.', '-');
    label.textContent = c.label;
    input.type = c.type;
    if (c.type === 'range') Object.assign(input, { min: c.min, max: c.max, step: c.step });
    if (c.type === 'text') input.maxLength = c.max;
    input.value = String(now);
    input.addEventListener('input', () => change(c.key, c.type === 'range' ? +input.value : input.value));
    row.append(label, input);
    if (c.type === 'color') colours.append(row);
    else rows.push(row);
  }
  $('panel').replaceChildren(...rows, colours);
}
function show(i: number) {
  if (!ok) return;
  open = (i + STYLES.length) % STYLES.length;
  const [style, title] = STYLES[open];
  dialog.className = 'g-' + style;
  $('bigname').textContent = title;
  if (!dialog.open) dialog.showModal();
  big.seen = true;
  big.to = null;
  put(true);
  panel();
  $('panel').scrollTop = 0;
}

$('sites').append(
  ...SITES.map(s => {
    const b = button(s.name, () => {
      site = s;
      build();
    });
    b.title = s.host + (s.path || '');
    return b;
  }),
);
$('again').addEventListener('click', () => build(dice));
$('prev').addEventListener('click', () => show(open - 1));
$('next').addEventListener('click', () => show(open + 1));
$('roll').addEventListener('click', () => reroll(views[open]));
$('reset').addEventListener('click', () => {
  const v = views[open];
  v.fixed = {};
  replace(v, Cards.roll(site, 0, { style: v.style }));
});
$('close').addEventListener('click', () => dialog.close());
dialog.addEventListener('close', () => {
  drop(big);
  big.busy = null;
  big.next = false;
  wake();
});
dialog.addEventListener('keydown', e => {
  if ((e.target as HTMLElement).tagName === 'INPUT') return;
  if (e.key === 'ArrowLeft') show(open - 1);
  if (e.key === 'ArrowRight') show(open + 1);
});
dialog.addEventListener('click', e => {
  if (e.target !== dialog) return;
  const r = dialog.getBoundingClientRect();
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close();
});
addEventListener('resize', () => {
  for (const v of [...views, big]) v.dirty = true;
  wake();
});
build();
