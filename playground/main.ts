import '../src/card/card.css';
import './style.css';
import markup from '../src/card/card.html?raw';
import { type Entry, mend } from '../src/card/entry';
import { type CardView, createCardView, type Mode } from '../src/card/view';
import type { Portrait, Tile } from '../src/engine/types';
import places from './sites.json';

/** An invented site photographed wide and narrow, with what was read from it: see `sites/photograph.ts`. */
interface Site {
  id: string;
  name: string;
  host: string;
  w: Tile[];
  n: Tile[];
  portrait: Portrait;
}
const SITES = places as unknown as Site[],
  KEY = 'cards-lab-1';
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
$('room').insertAdjacentHTML('beforeend', markup);

const portrait = (s: Site) => s.portrait;

/** `made`: when the site got its card, as the extension keeps it. */
const store: Record<string, Entry & { made?: number; note?: string }> = {};
try {
  const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
  for (const s of SITES) {
    const e = mend(saved[s.id], portrait(s));
    if (e) store[s.id] = { ...e, made: saved[s.id].made || Date.now() };
  }
} catch {
  // private window
}
let site = SITES[0],
  job = 0,
  view: CardView | null = null;

const make = $<HTMLButtonElement>('make'),
  note = $('note');
const label = (mode: Mode) => {
  make.textContent = mode !== 'page' ? 'Back to site' : store[site.id] ? 'Open card' : 'Make a card';
};
try {
  view = createCardView({
    $,
    portrait: () => portrait(site),
    fresh: () => portrait(site),
    made: () => store[site.id]?.made,
    get: () => store[site.id] ?? null,
    set: e => {
      store[site.id] = { ...e, made: store[site.id]?.made ?? Date.now() };
    },
    save(note) {
      if (note) store[site.id].note = note;
      try {
        localStorage.setItem(KEY, JSON.stringify(store));
      } catch {
        // private window
      }
      return undefined;
    },
    discard() {
      delete store[site.id];
      clearTimeout(minis[site.id]);
      $('tabs').querySelector(`[data-id="${site.id}"] canvas`)?.remove();
    },
    landed: color => {
      $('tabs').dataset.landed = color; // the extension's icon shows "+1" here
    },
    changed: () => mini(site),
    mode: label,
    failed: () => {
      note.textContent = 'The browser stopped the graphics. Reload the page.';
    },
  });
} catch (e) {
  console.error(e);
}

// ---------- sites, like tabs of a browser ----------
const minis: Record<string, ReturnType<typeof setTimeout>> = {}; // drawn after the hand has let go, not at every step of a slider
function mini(s: Site) {
  const b = $('tabs').querySelector(`[data-id="${s.id}"]`);
  if (!b || !store[s.id]) return;
  let c = b.querySelector('canvas');
  if (!c) {
    c = document.createElement('canvas');
    b.prepend(c);
  }
  const place = c;
  clearTimeout(minis[s.id]);
  minis[s.id] = setTimeout(
    () => view?.later(`tab${s.id}`, () => store[s.id] && view?.thumb(place, portrait(s), store[s.id].card, 24)),
    700,
  );
}
async function open(v: CardView, s: Site, keepMode = false) {
  const me = ++job;
  if (!keepMode) v.show('page');
  v.wait();
  site = s;
  for (const b of $('tabs').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.id === s.id));
  make.disabled = true;
  note.textContent = 'Loading the site';
  try {
    const shape = $('room').clientWidth > $('room').clientHeight ? 'w' : 'n',
      i = new Image();
    i.src = `./${s.id}-${shape}.jpg`;
    await i.decode();
    if (me !== job) return;
    v.load(i, s[shape]);
    $('stage').setAttribute('aria-label', `${s.name} site`);
    make.disabled = false;
    note.textContent = '';
    label(v.mode);
  } catch (e) {
    console.error(e);
    if (me === job) note.textContent = "The picture of this site didn't load. Reload the page or pick another site.";
  }
}
if (view) {
  const v = view;
  Object.assign(window, { view }); // for the tests
  $('tabs').replaceChildren(
    ...SITES.map(s => {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.id = s.id;
      b.textContent = s.name;
      b.onclick = () => open(v, s);
      return b;
    }),
  );
  SITES.forEach(mini);
  make.onclick = () => (v.mode === 'page' ? v.open() : v.close());
  let sized: ReturnType<typeof setTimeout>;
  addEventListener('resize', () => {
    clearTimeout(sized);
    sized = setTimeout(() => open(v, site, true), 180);
  });
  open(v, site);
} else {
  make.disabled = true;
  note.textContent =
    "The card can't be drawn without WebGL 2, and this browser has it off. Turn on hardware acceleration in the browser settings and reload the page.";
}
