// The finished card and everything a person can do with it. Used by the prototype and by the extension alike.

import { decodeBase64 } from '../bytes';
import type { Back } from '../engine/backs';
import { canvas, pen } from '../engine/canvas';
import * as Cards from '../engine/cards';
import type { CardObject } from '../engine/objects';
import * as Objects from '../engine/objects';
import type { Card, Keep, Portrait, Style, Tile, Value, Vec3 } from '../engine/types';
import { NOTE_MAX } from '../store/cards';
import { CARD_LIMIT } from '../store/limits';
import previews from './assets/previews.webp?inline';
import { common, type Entry, roll } from './entry';
import { createMeter } from './meter';
import { cutPhoto, deskColour } from './photo';
import { createRows, make, type Row, soon } from './rows';
import { type Carried, createStage } from './stage';
import { TIMES } from './stage-shaders';

/** The page as it was, the card forming or going back, the finished card, the card with its menu. */
export type Mode = 'page' | 'form' | 'card' | 'edit';
/** 'form': the new design forms over the old one, otherwise it just replaces it. */
type How = 'form' | '';
type Timer = ReturnType<typeof setTimeout> | undefined;

interface Action {
  id: string;
  label: string;
  /** Markup of an SVG of 20 by 20, drawn with lines like the other buttons. */
  icon: string;
  /** `keyboard`: it was asked for from the keyboard, so it happens at once. */
  run(keyboard?: boolean): void;
}
interface Spot {
  x: number;
  y: number;
  w: number;
  h: number;
}
interface Draft {
  entry: Entry;
  portrait: Portrait;
}
/** The place the card lives in: a page of the prototype or the layer over a site. */
interface CardHost {
  /** An element of the markup by its id. */
  $<T extends HTMLElement = HTMLElement>(id: string): T;
  /** What the card is drawn from: for a stored card, the page as it was then. */
  portrait(): Portrait;
  /** The page as it is now. */
  fresh(): Portrait;
  get(): Entry | null;
  set(entry: Entry, portrait: Portrait): void;
  /** When this page got its card, milliseconds; nothing if it has none yet. */
  made(): number | undefined;
  /** Shows the card in the collection. Without it there is no such button. */
  hub?(): void;
  /** Pixels that a bare card leaves free for what the host says about it: under the card, on a phone above it. */
  words?(): number;
  /** More buttons beside the card, after the view's own. */
  actions?: Action[];
  /** Something of the host lies over the card and gets the keys and clicks itself. */
  covered?(): boolean;
  /** Stores what `get` returns; false in the end if that didn't work. `note` comes with a card that was just made: what the person wrote about it, or ''. */
  save(note?: string): Promise<boolean | 'full'> | undefined;
  /** What the person wrote about this page before it had a card of its own. */
  note?(): string;
  /** The card made just now was not wanted: `get` returns nothing again. */
  discard?(): void;
  /** The stored card has just gone through the edge of the window to the icons; `color` is its light. */
  landed?(color: string): void;
  /** The design is about to look different. */
  changed(): void;
  mode(mode: Mode): void;
  /** The browser took the graphics away. */
  failed(): void;
  /** The page is back in its place. */
  closed?(): void;
  /** The person closes a bare card: whoever put it here takes it away with `clear`, when it is ready to. Without this it goes at once. */
  leave?(): void;
}
export type CardView = ReturnType<typeof createCardView>;

const calm = matchMedia('(prefers-reduced-motion: reduce)'),
  narrow = () => innerWidth <= 760;
/** The order of the small pictures in previews.webp, 101 by 120 each. */
const PREVIEWS: Style[] = [
  'engraving',
  'pearl',
  'tile',
  'patch',
  'enamel',
  'foil',
  'water',
  'receipt',
  'glass',
  'screen',
  'insert',
  'board',
  'graffiti',
  'neon',
];

/** When a card came to the collection: the day, with the year when it is not this one. */
function since(made: number, now = Date.now()): string {
  const d = new Date(made),
    today = new Date(now);
  if (d.toDateString() === today.toDateString()) return 'Added to your collection today';
  const year = d.getFullYear() === today.getFullYear() ? undefined : 'numeric';
  return `In your collection since ${d.toLocaleDateString('en-US', { day: 'numeric', month: 'long', year })}`;
}

/** `bare`: no page and no desk, the card lies on whatever is under the canvas. Such a view is used with `take` and `clear` in place of `load` and `open`. */
export function createCardView(env: CardHost, { bare = false } = {}) {
  const { $ } = env,
    mine = () => env.get() as Entry,
    save = (note?: string) => {
      if (fresh) return; // nothing is stored before the person says so
      const e = env.get();
      if (e) e.v = 2;
      return env.save(note);
    },
    get = Cards.get;
  let mode: Mode = 'page',
    ms = 0,
    last = 0,
    past: Draft[] = [],
    known = false, // the page had a card before this opening
    just = false, // the card was made in this opening
    fresh = false, // and is not stored yet
    saving = false,
    away = -1, // milliseconds since the stored card began to fly to the toolbar
    start = { x: 0, y: 0, w: 1 }, // where it was then
    live: CardObject | null = null,
    rear: CardObject | null = null, // the other side of the same card, once it was asked for
    up = false, // and it is the one that is seen
    ready = bare;
  const memo = $<HTMLInputElement>('memo');
  memo.maxLength = NOTE_MAX;
  const stage = createStage($<HTMLCanvasElement>('stage'), { bare });
  if (!Objects.init(stage.gl)) throw new Error('WebGL 2');
  stage.painter(Objects.render);
  const queue: { key: string; fn: () => unknown }[] = []; // small pictures are drawn one per frame
  function later(key: string, fn: () => unknown) {
    const i = queue.findIndex(q => q.key === key);
    if (i >= 0) queue.splice(i, 1);
    queue.push({ key, fn });
    run();
  }

  // ---------- objects: the old one is freed only when it is no longer on the stage ----------
  const old: CardObject[] = [];
  const draft = (): Draft => ({ entry: structuredClone(mine()), portrait: env.portrait() });
  // A new design is prepared in pieces, a few milliseconds a frame; the old card stays on until the new one can be drawn without a wait.
  // While one is being prepared, only the latest wish is remembered, so a slider never builds up a queue.
  let wish: How | null = null,
    cooking: Promise<void> | null = null,
    pot: CardObject | null = null; // what is being prepared
  function put(how: How = '') {
    wish = how || wish || '';
    // A replacement design supersedes a bake in progress. Let continuous
    // slider edits finish a preview so the card still moves under the hand.
    if (how === 'form' && pot) {
      Objects.free(pot);
      pot = null;
    }
    // The other side belongs to this design; another size of the window leaves it as it is.
    if (made && !up && !same(made, draft())) blind();
    env.changed();
    return (cooking ||= cook().finally(() => {
      cooking = null;
      run();
    }));
  }
  // The next design is made while the pointer is still on its way to the button, so the press finds it ready.
  let early: { draft: Draft; obj: CardObject; done: Promise<unknown>; idle: boolean } | null = null;
  const same = (a: Draft, b: Draft) =>
    a.portrait === b.portrait && JSON.stringify(a.entry.card) === JSON.stringify(b.entry.card);
  function foresee(next: Draft | undefined, idle = false) {
    if (!next || dead || !ready || back || cooking || (mode === 'page' && !bare) || (early && same(early.draft, next)))
      return;
    forget();
    const obj = Objects.make(next.portrait, next.entry.card);
    // When cook takes the preview it gets the foreground budget immediately.
    const done = Objects.prepare(obj, ...stage.face(), idle ? () => early?.obj === obj : undefined);
    early = { draft: next, obj, done, idle };
  }
  function forget() {
    if (early) Objects.free(early.obj);
    early = null;
  }
  async function cook() {
    while (wish !== null) {
      const how = wish,
        order = taken;
      wish = null;
      const what = { entry: mine(), portrait: env.portrait() },
        soon = early && same(early.draft, what) ? early : null;
      if (!soon) forget();
      const o = soon?.obj ?? Objects.make(what.portrait, what.entry.card);
      pot = o;
      if (soon) {
        early = null;
        await soon.done;
        if (dead) return;
        if (pot !== o) continue;
      }
      while (!Objects.has(o, ...stage.face())) {
        const ok = await Objects.prepare(o, ...stage.face());
        if (dead) return;
        if (!ok) break;
      }
      if (pot !== o) continue;
      pot = null;
      if (order !== taken) {
        Objects.free(o); // the card was taken away meanwhile
        continue;
      }
      if (live) old.push(live);
      live = o;
      if (up && rear) {
        const other = rear;
        await Objects.prepare(other, ...stage.face());
        if (dead) return;
        if (up && rear === other) stage.change(other);
      } else if (how === 'form' && !calm.matches && mode !== 'page') stage.recast(o);
      else stage.change(o);
      run();
    }
  }
  // ---------- the other side ----------
  let made: Draft | null = null, // what the other side belongs to
    turning: { of: Draft; done: Promise<boolean> } | null = null;
  function blind() {
    if (rear) old.push(rear);
    rear = made = null;
  }
  /** Makes the other side of the card ready to be shown without a wait. False if that did not work or the card has changed or gone meanwhile. */
  function behind(backs: Record<Style, Back>): Promise<boolean> {
    if (dead || !env.get()) return Promise.resolve(false);
    const of = draft(),
      order = taken;
    if (turning && same(turning.of, of)) return turning.done;
    const gone = () => dead || mode === 'page' || order !== taken || !env.get() || !same(of, draft()),
      make = async () => {
        while (cooking) await cooking;
        if (gone() || !live) return false;
        if (rear && !up && made && !same(made, of)) blind();
        if (!rear) {
          rear = Objects.make(of.portrait, of.entry.card, backs[of.entry.card.style]);
          made = of;
        }
        const o = rear;
        // Don't make a turn wait in the bake queue behind the next card.
        if (early?.idle && !Objects.has(o, ...stage.face()) && !Objects.has(early.obj, ...stage.face())) forget();
        // The window may get another size meanwhile.
        for (let i = 0; i < 4 && !Objects.has(o, ...stage.face()); i++)
          if (!(await Objects.prepare(o, ...stage.face())) || gone() || rear !== o) return false;
        return !gone() && rear === o;
      },
      done = make()
        .catch(e => {
          console.error(e);
          if (!dead) blind();
          return false;
        })
        .finally(() => {
          if (turning?.done === done) turning = null;
        });
    turning = { of, done };
    return done;
  }
  /** Which side of the card is seen. False: there is no such side any more. */
  function side(back: boolean) {
    if (back === up) return true;
    const o = back ? rear : live;
    if (back && !o) return false;
    up = back;
    stage.unpress();
    stage.settle();
    if (o) stage.change(o);
    run();
    return true;
  }
  const sweep = () => {
    if (!stage.busy()) while (old.length) Objects.free(old.pop() as CardObject);
  };
  async function flat(cv: HTMLCanvasElement, site: Portrait, card: Card, w: number, h: number) {
    const o = Objects.make(site, card);
    cv.width = w;
    cv.height = h;
    try {
      if (!(await Objects.prepare(o, w, h)) || dead) return false;
      await stage.snapshot(o, cv, [w, h]);
      return !stage.gl.isContextLost();
    } finally {
      if (!dead) Objects.free(o);
    }
  }
  async function thumb(cv: HTMLCanvasElement, site: Portrait, card: Card, px: number) {
    await flat(cv, site, card, Math.round(px * 1.26 * 2), Math.round(px * 1.5 * 2));
  }
  /** A flat picture of this design, `h` pixels high, its shadow on a transparent ground, as sharp as the card allows. */
  async function capture(cv: HTMLCanvasElement, site: Portrait, card: Card, h: number) {
    const w = Math.round((h * 1.26) / 1.5),
      [fw, fh] = stage.face();
    if (
      live &&
      mode !== 'page' &&
      Objects.has(live, fw, fh) &&
      fw >= w &&
      fh >= h &&
      JSON.stringify(live.card) === JSON.stringify(Cards.clean(card))
    ) {
      cv.width = w;
      cv.height = h;
      await stage.snapshot(live, cv, [fw, fh]);
      return !stage.gl.isContextLost();
    }
    return flat(cv, site, card, w, h);
  }

  // ---------- one page: its photo and its blocks ----------
  function setPhoto(photo: ImageBitmap | HTMLImageElement | HTMLCanvasElement, blocks: Tile[]) {
    const [w, h] = roomy(),
      cut = cutPhoto(photo, blocks, w / h);
    stage.size(w, h, devicePixelRatio);
    // A stored card only fades in over the page. `known` is settled when a card is opened.
    const whole = opening || mode !== 'page' ? known : !!env.get();
    stage.site(cut.photo, cut.blocks, deskColour(cut.photo).map(v => v * 0.92) as Vec3, whole);
    layout(true);
  }
  function load(photo: ImageBitmap | HTMLImageElement | HTMLCanvasElement, blocks: Tile[]) {
    past = [];
    setPhoto(photo, blocks);
    if (env.get()) put();
    ready = true;
    tools();
    run();
  }
  let sized = false; // the canvas is empty since it got another size
  /** The window is changing its size: called for every step of it, then `reload` once. */
  function stretch() {
    if (!ready || dead) return;
    stage.size(...roomy(), devicePixelRatio, true);
    layout(true);
    sized = true;
    run();
  }
  /** The same page after the window has changed its size, with a photo cut anew. Whatever is going on with the card goes on. */
  function reload(photo: ImageBitmap | HTMLCanvasElement, blocks: Tile[]) {
    if (!ready || dead) return;
    setPhoto(photo, blocks);
    sized = true;
    if (env.get() && (cooking || !live || !Objects.has(live, ...stage.face()))) put();
    run();
  }
  // ---------- without a page: the card is taken from a list and given back ----------
  let taken = 0;
  /** Shows the card of `env.get()` in its place, lying flat. Resolves when it can be seen; false if it was called off. */
  async function take(): Promise<boolean> {
    const me = ++taken;
    if (mode !== 'page') clear();
    if (me !== taken) return false;
    past = [];
    measure();
    put();
    await cooking;
    if (dead || !ready || me !== taken) return false;
    ms = REST;
    last = 0;
    show('card');
    layout(true);
    prepare();
    run();
    return true;
  }
  /** Takes everything off the canvas and frees the card. */
  function clear() {
    taken++;
    shuffle = preview = undefined;
    wish = null; // there is no card any more to make it from
    show('page');
    stage.empty();
    if (pot) Objects.free(pot); // stops the work on it
    pot = null;
    if (live) old.push(live);
    live = null;
    up = false;
    stage.steady(false, true);
    blind();
    sweep();
  }
  // A room that is not shown has no size; it will be as large as the window.
  const roomy = () => [$('room').clientWidth || innerWidth, $('room').clientHeight || innerHeight] as const;
  function measure() {
    stage.size(...roomy(), devicePixelRatio);
    layout(true);
  }
  let opening = false;
  async function open() {
    if (!ready || mode !== 'page' || opening) return;
    known = !!env.get();
    const ahead = !known && !cooking && !calm.matches;
    if (!known) {
      just = fresh = true;
      $('keep-it').textContent = 'Okay, save it';
      memo.value = env.note?.() ?? '';
      layout(true);
      env.set({ card: auto(), pins: [], v: 2 }, env.fresh());
      put();
    }
    // The page stays as it is for the moment the browser needs to prepare the card.
    opening = true;
    const s = env.portrait();
    await (ahead ? soonReady() : cooking);
    opening = false;
    if (dead || !ready || mode !== 'page' || env.portrait() !== s) return;
    last = 0;
    if (known) {
      // Nothing is being made, so the card is simply there.
      ms = REST;
      shown = 0;
      stage.veil(0);
      show('card');
      layout(true);
      prepare();
    } else {
      show('form');
      ms = calm.matches ? TIMES.end : 0;
    }
    run();
  }
  /** When the card itself begins to show. */
  const appears = (o: CardObject) => (o.style === 'insert' ? TIMES.turn : TIMES.take)[0];
  /** Until then only the page moves, so the card may be finished meanwhile. Resolves at once on a fast graphics card. A slow one would stop halfway, so it finishes the card first. */
  async function soonReady() {
    const o = pot,
      done = cooking,
      idle = () => dead || cooking !== done,
      until = async (ok: () => boolean) => {
        while (!idle() && !ok()) await new Promise(r => setTimeout(r, 4));
      };
    if (!o || !done) return done;
    stage.change(o); // its shape, the picture comes later
    await Promise.all([Objects.warm(o.style), until(stage.compiled)]);
    if (idle()) return done;
    const from = performance.now();
    await stage.rehearse();
    // The whole window drawn twice tells how fast the graphics card is.
    if (idle() || performance.now() - from > QUICK) return done;
    Objects.slices(true);
    done.finally(() => Objects.slices(false)).catch(() => {});
  }
  /** Milliseconds for that on a fast one. */
  const QUICK = 24;
  /** Milliseconds after which nothing of the creation is left to see. */
  const REST = TIMES.settle[0] + TIMES.settle[1];
  let shown = 1; // how much of the card that was already there has appeared
  function close() {
    if (mode === 'page' || back || saving || away >= 0) return;
    if (bare) {
      if (env.leave) {
        if (mode === 'edit') show('card');
        env.leave();
        return;
      }
      clear();
      env.closed?.();
      return;
    }
    show('card');
    mode = 'form';
    tools();
    back = 1;
    run();
  }
  let answer: Promise<boolean> | null = null,
    lain: (() => void) | null = null; // called when the card being made lies on the desk, or is gone
  /** The card just made is stored and flies into the toolbar, to the icon it came from. False: it could not be stored and stays. */
  function keep(): Promise<boolean> {
    return (answer ||= agree().finally(() => {
      answer = null;
    }));
  }
  async function agree(): Promise<boolean> {
    // The window under the icon may ask while the card is still forming.
    if (fresh && !back && (mode === 'page' || mode === 'form'))
      await new Promise<void>(done => {
        lain = done;
      });
    if (dead || !fresh || back || (mode !== 'card' && mode !== 'edit')) return false;
    saving = true;
    fresh = false;
    tools(); // nothing more is written while it is being stored
    const saved = await save(memo.value);
    const ok = saved !== false && saved !== 'full';
    while (cooking) await cooking.catch(() => {}); // the design that was asked for last is the one that flies
    saving = false;
    if (dead || (mode !== 'card' && mode !== 'edit')) return ok;
    if (!ok) {
      fresh = true;
      $('keep-it').textContent =
        saved === 'full' ? `Collection full · ${CARD_LIMIT} cards` : 'Couldn’t save it, try again';
      tools();
      return false;
    }
    by(false);
    start = stage.whereabouts();
    show('form');
    if (calm.matches) {
      known = true; // it fades out like a card that was already there
      back = 1;
      env.landed?.(stage.glow());
    } else {
      away = 0;
      flared = false;
    }
    run();
    return true;
  }
  const FLIGHT = 780,
    WIND = 150; // it draws back before the throw
  const soft = (t: number) => t * t * (3 - 2 * t),
    part = (t: number, from: number, long: number) => Math.min(1, Math.max(0, (t - from) / long));
  /** The card on its way, so many milliseconds after the start: back a little, then to the side and up through the edge of the window. */
  function course(t: number): Carried {
    const q = part(t, WIND - 20, 470),
      wound = (1 - (1 - part(t, 0, WIND)) ** 3) * (1 - soft(Math.min(1, q * 2.4))),
      across = 1 - (1 - q ** 1.7) ** 1.5,
      small = 34,
      [w] = roomy();
    return {
      x: start.x + (w - (narrow() ? 40 : 128) - start.x) * across - start.w * 0.09 * wound,
      y: start.y + (-small - start.y) * q ** 3 + start.w * 0.05 * wound,
      w: start.w * (small / start.w) ** across * (1 - 0.08 * wound),
      flat: across,
      turn: -0.22 * wound + 0.55 * Math.sin(Math.PI * q),
      roll: 0.1 * wound - 0.42 * Math.sin(Math.PI * q),
    };
  }
  let flared = false;
  function fly() {
    const now = course(away),
      left = now.w / start.w;
    // The desk goes with the throw, not before it.
    stage.veil(1 - soft(part(away, WIND, 300)));
    // The smaller it gets the fewer pixels it is lit in, in steps, as each needs a picture of its own.
    stage.quality(Math.min(fine, left > 0.5 ? 1 : left > 0.25 ? 0.5 : 0.25));
    if (away > WIND + 40) now.trail = [1, 2, 3, 4, 5].map(i => course(away - i * 13));
    stage.carry(now);
    // Light spills from the edge at the moment the card goes through it.
    if (!flared && away > WIND + 400) {
      flared = true;
      const f = $('flare'),
        [w] = roomy();
      f.style.left = `${w - (narrow() ? 40 : 128)}px`;
      f.style.color = stage.glow();
      env.landed?.(f.style.color);
      f.animate(
        [
          { opacity: 0, transform: 'scale(0.4)' },
          { opacity: 1, transform: 'scale(1)', offset: 0.3 },
          { opacity: 0, transform: 'scale(1.25)' },
        ],
        { duration: FLIGHT - WIND - 410, easing: 'ease-out' },
      );
    }
  }
  function show(m: Mode) {
    mode = m;
    if (m === 'page') {
      if (away >= 0) {
        away = -1;
        stage.carry(null);
        stage.quality(fine);
      }
      just = false;
      if (fresh) {
        fresh = false;
        env.discard?.();
      }
      ms = 0;
      back = 0;
      shown = 1;
      stage.veil(1);
      if (!bare) forget(); // in a list it may already be the next card
    }
    $('panel').hidden = m !== 'edit';
    if (m === 'edit') {
      panel();
      warmAll();
    }
    layout();
    env.mode(m);
    tools();
    if (m !== 'form') landing();
  }
  function landing() {
    lain?.();
    lain = null;
  }
  // While the menu is open the other materials are compiled one by one in the background, so that choosing one never waits for it.
  let warming = false;
  async function warmAll() {
    if (warming) return;
    warming = true;
    const pause = (t: number) => new Promise(r => setTimeout(r, t));
    await pause(500);
    for (const [id] of Cards.STYLES) {
      if (dead || mode !== 'edit') break;
      while (cooking) await cooking;
      if (dead) break;
      await Objects.warm(id);
      await pause(120);
    }
    warming = false;
  }
  // The card stands in the middle; with the menu open the two of them are centred together.
  let spot: Spot | null = null; // the card on the screen, in pixels of the room
  function layout(jump = false) {
    const [w, h] = roomy(),
      P = $('panel'),
      GAP = 18,
      // Room under the card: for the button of a new one, or for the date and its buttons.
      strip = just ? (narrow() ? 132 : 76) : known && mode !== 'edit' ? (narrow() ? 154 : 92) : 0,
      words = bare && mode !== 'edit' ? (env.words?.() ?? 0) : 0;
    let x = 0,
      y = 0,
      k = 0.66;
    if (mode === 'edit' && narrow()) {
      const free = 1 - (P.offsetHeight + 8) / h;
      k = Math.min(free - 0.05, (0.84 * 1.2 * w) / h);
      y = 0.5 - free / 2;
    } else {
      if (mode === 'edit') x = -(P.offsetWidth + GAP) / 2 / w;
      if (strip) {
        k = Math.min(k, (0.84 * 1.2 * w) / h, 1 - (strip + 12) / h);
        y = Math.max(0, strip / h - (1 - k) / 2);
      }
      if (words) {
        // On a phone lying on its side there is little height: the card gets smaller.
        k = Math.min(k, Math.max(0.35, 1 - (words + (narrow() ? 76 : 12)) / h));
        const free = (h - Math.min(k * h, 0.84 * w * 1.2)) / 2,
          most = narrow() ? free - 76 : free - 12; // the buttons of a phone stay on the screen
        y = (Math.max(0, Math.min(words - free, most)) / h) * (narrow() ? -1 : 1);
      }
    }
    stage.layout(x, y, k, jump);
    run();
    const ch = Math.min(k * h, 0.84 * w * 1.2),
      cw = ch / 1.2;
    spot = { x: w * (0.5 + x) - cw / 2, y: h * (0.5 - y) - ch / 2, w: cw, h: ch };
    if (mode === 'edit' && !narrow()) {
      P.style.left = spot.x + cw + GAP + 'px';
      const top = Math.max(12, h / 2 - P.offsetHeight / 2);
      P.style.top = top + 'px';
      P.style.transformOrigin = `${-GAP}px ${spot.y + ch - 18 - top}px`;
    } // closing, it keeps the corner it grew out of
    // Not wider than the card, or it would lie under the menu beside it.
    $('ask').style.width = `${Math.min(w - 24, Math.max(270, Math.min(400, cw)))}px`;
    $('kept').style.left = `${w / 2}px`;
    $('kept').style.top = `${spot.y + ch + 18}px`;
    const T = $('tools').style;
    if (narrow()) {
      T.left = '50%';
      T.translate = '-50%';
      T.bottom = '';
      T.top = spot.y + ch + (just ? 80 : strip ? 106 : 16) + 'px';
    } else {
      T.left = spot.x + cw + 12 + 'px';
      T.translate = '';
      T.top = '';
      T.bottom = h - spot.y - ch + 'px';
    }
  }

  // ---------- controls beside the card: only while the pointer is near, or after a tap ----------
  let leave: Timer,
    near = false;
  let stuck = '';
  /** What stands under a new card goes where the card goes, also when the menu opens beside it. */
  function follow() {
    if (!just || away >= 0) return;
    const { x, y, w } = stage.whereabouts(),
      to = `calc(${x.toFixed(1)}px - 50%) ${(y + w * 0.6 + 18).toFixed(1)}px`;
    if (to !== stuck) $('ask').style.translate = stuck = to;
  }
  function tools() {
    const asked = (fresh || saving) && !back && (mode === 'card' || (mode === 'edit' && !narrow()));
    $('ask').classList.toggle('on', asked);
    $('ask').inert = !asked;
    memo.readOnly = saving;
    $('tools').classList.toggle('on', near && mode === 'card');
    $('tools').classList.toggle('off', mode !== 'card');
    $('back').hidden = !past.length;
    const there = known && mode === 'card' && !back;
    $('kept').classList.toggle('on', there);
    $('kept').inert = !there;
    if (there) $('since').textContent = since(env.made() ?? Date.now());
  }
  function hover(on: boolean) {
    clearTimeout(leave);
    if (on) {
      if (!near) {
        near = true;
        tools();
      }
    } else if (near)
      leave = setTimeout(() => {
        near = false;
        tools();
      }, 260);
  }
  const over = (e: MouseEvent, m = 0) => {
    const r = $('room').getBoundingClientRect(),
      x = e.clientX - r.left,
      y = e.clientY - r.top;
    return !!spot && x > spot.x - m && x < spot.x + spot.w + m && y > spot.y - m && y < spot.y + spot.h + m;
  };
  $('room').addEventListener('pointermove', e => {
    if (e.pointerType === 'mouse') hover(over(e) || (near && over(e, 60)) || $('tools').contains(e.target as Node));
  });
  $('room').addEventListener('pointerleave', e => {
    if (e.pointerType === 'mouse') hover(false);
  });
  $('stage').addEventListener('click', e => {
    if (env.covered?.()) return;
    if (mode === 'edit') {
      by(false);
      return show('card');
    }
    if (mode !== 'card') return;
    if (!over(e, 24)) {
      if (!just) close(); // a new card waits for an answer
      return;
    }
    if (e.pointerType !== 'mouse') {
      clearTimeout(leave);
      near = !near;
      tools();
    }
  });

  // ---------- design ----------
  function change(card: Card, how: How = '', portrait = env.portrait(), pins = mine().pins) {
    past.push(draft());
    if (past.length > 60) past.shift();
    if (portrait === env.portrait()) Object.assign(mine(), { card, pins });
    else env.set({ ...mine(), card, pins }, portrait);
    save();
    put(how);
    tools();
  }
  // While the card rests, the menu is built and the next variant is prepared, so that neither makes anyone wait.
  const anySeed = () => 1 + Math.floor(Math.random() * 1e6);
  let seed = anySeed(),
    soonest: Timer;
  const kept = () => {
    const keep: Keep = {};
    for (const k of mine().pins) keep[k] = get(mine().card, k);
    return keep;
  };
  function ahead() {
    if (dead || mode === 'page' || mode === 'form') return;
    if (!built) panel();
    Objects.warm(rolled().entry.card.style);
  }
  const prepare = () => {
    clearTimeout(soonest);
    soonest = setTimeout(ahead, 900);
  };
  // One prospective shuffle and one material preview. Cards are replaced on edits.
  let shuffle: { portrait: Portrait; seed: number; pins: string; card: Card } | undefined;
  let preview: { source: Card; portrait: Portrait; card: Card } | undefined;
  function material(style: Style) {
    const source = mine().card,
      portrait = env.portrait();
    if (preview?.source !== source || preview.portrait !== portrait || preview.card.style !== style)
      preview = { source, portrait, card: Cards.wear(source, style, portrait) };
    return preview.card;
  }
  const whole = (card: Card, portrait = env.portrait()): Draft => ({ entry: { card, pins: mine().pins }, portrait }),
    // A new card is made from the page as it is now, even if the stored one was made from an older look of it.
    rolled = () => {
      const portrait = env.fresh(),
        keep = kept(),
        pins = JSON.stringify(keep);
      if (shuffle?.portrait !== portrait || shuffle.seed !== seed || shuffle.pins !== pins)
        shuffle = { portrait, seed, pins, card: roll(portrait, seed, keep) };
      return whole(shuffle.card, portrait);
    };
  let again = false; // one press on "another" is often followed by the next
  function reroll(e: MouseEvent) {
    if (!ready) return;
    const { entry, portrait } = rolled();
    again = true;
    shuffle = undefined;
    seed = anySeed();
    change(entry.card, 'form', portrait);
    if (mode === 'edit') panel(e);
    prepare();
  }
  // Name and colours fit every material. A detail of one material can only be kept together with that material.
  function pinned(key: string, on: boolean, style = mine().card.style) {
    let a = mine().pins.filter(k => k !== key);
    if (on) {
      a.push(key);
      if (key !== 'style' && !common(key) && !a.includes('style')) a.push('style');
      if (key === 'style') {
        const own = Cards.controls(style).map(c => c.key);
        a = a.filter(k => k === 'style' || common(k) || own.includes(k));
      }
    } else if (key === 'style') a = a.filter(common);
    return a;
  }
  let group = 0; // a drag of a slider is one step back, not fifty
  function edit(key: string, value: Value, joined = false) {
    const card = Cards.set(mine().card, key, value),
      pins = pinned(key, true);
    if (joined && Date.now() - group < 900 && past.length) {
      Object.assign(mine(), { card, pins });
      save();
      put();
    } else change(card, '', undefined, pins);
    if (joined) group = Date.now();
    ways();
  }
  const auto = () => roll(env.portrait(), 0),
    // Not compared with `auto()`: a card made by an older version is still untouched. Every change by hand leaves a pin.
    isAuto = () => !mine().card.seed && !mine().pins.length;

  const row = createRows(edit);
  function ways() {
    $<HTMLButtonElement>('undo').disabled = !past.length;
    $<HTMLButtonElement>('first').disabled = isAuto();
  }
  let rows: Record<string, Row> = {},
    built: Style | null = null,
    title = ''; // rows stay in place while the material is the same, so values can glide
  // Ready-made pictures of the materials, side by side. Drawing them live would mean compiling every material when the menu opens.
  let pictures: Promise<ImageBitmap> | undefined;
  const previewsReady = () =>
    (pictures ??= createImageBitmap(
      new Blob([decodeBase64(previews.slice(previews.indexOf(',') + 1))], {
        type: 'image/webp',
      }),
    ));
  const picture = (id: Style) => {
    const cv = canvas(101, 120),
      n = PREVIEWS.indexOf(id);
    previewsReady().then(all => pen(cv).drawImage(all, n * 101, 0, 101, 120, 0, 0, 101, 120));
    return cv;
  };
  let intent: Timer;
  const COLS =
    Cards.STYLES.length > 12 ? 7 : Cards.STYLES.length > 10 ? 6 : Cards.STYLES.length > 7 ? 5 : Cards.STYLES.length;
  function frame() {
    // what every material has in common, built once
    const P = $('panel'),
      mark = make('i', { className: 'mark' }),
      name = $<HTMLInputElement>('c-name'),
      send = soon(() => edit('name', name.value, true));
    name.addEventListener('input', send);
    name.onkeydown = e => {
      if (e.key === 'Enter') name.blur();
    };
    name.onblur = () => {
      name.scrollLeft = 0;
    };
    $('styles').append(
      mark,
      ...Cards.STYLES.map(([id, name]) => {
        const b = make('button', { type: 'button' }, picture(id));
        b.dataset.id = id;
        b.setAttribute('aria-label', name);
        b.onclick = e => {
          if (mine().card.style === id) return;
          change(material(id), 'form', undefined, pinned('style', true, id));
          ways();
          panel(e);
        };
        b.onpointerenter = e => {
          if (e.pointerType !== 'mouse') return;
          $('stylename').textContent = name;
          intent = setTimeout(() => foresee(whole(material(id))), 90);
        };
        b.onpointerleave = () => {
          clearTimeout(intent);
          $('stylename').textContent = title;
        };
        return b;
      }),
    );
    $('styles').style.setProperty('--n', String(COLS));
    $('styles').style.setProperty('--rows', String(Math.ceil(Cards.STYLES.length / COLS)));
    P.addEventListener('scroll', fade, true);
    sheet(P);
  }
  const fade = () => {
    for (const el of [$('body'), $('controls')]) {
      el.classList.toggle('above', el.scrollTop > 1);
      el.classList.toggle('below', el.scrollHeight - el.clientHeight - el.scrollTop > 1);
    }
  };
  let reveal: Animation | undefined;
  function panel(e?: MouseEvent) {
    const { card } = mine(),
      list = Cards.controls(card.style).filter(c => c.type !== 'text'),
      first = !built;
    if (first) frame();
    if (built !== card.style) {
      const inks = list.filter(c => c.type === 'color'),
        rest = list.filter(c => c.type !== 'color'),
        keep = built ? inks.map(c => c.key) : [];
      const next: Record<string, Row> = {};
      for (const c of list) next[c.key] = (keep.includes(c.key) && rows[c.key]) || row(c);
      rows = next;
      built = card.style;
      $('inks').replaceChildren(...inks.map(c => rows[c.key].el));
      const controls = $('controls');
      reveal?.cancel();
      controls.replaceChildren(...rest.map(c => rows[c.key].el));
      controls.scrollTop = 0;
      if (!first && e?.detail)
        reveal = controls.animate([{ opacity: 0.4 }, { opacity: 1 }], {
          duration: calm.matches ? 100 : 120,
          easing: 'cubic-bezier(0.23, 1, 0.32, 1)',
        });
      for (const c of rest) rows[c.key].set(get(card, c.key));
    }
    for (const c of list) rows[c.key].set(get(card, c.key), !first);
    if (root().activeElement !== $('c-name')) $<HTMLInputElement>('c-name').value = card.name;
    const at = Cards.STYLES.findIndex(s => s[0] === card.style),
      mark = $('styles').querySelector('.mark') as HTMLElement;
    title = $('stylename').textContent = Cards.STYLES[at][1];
    mark.style.transition = first ? 'none' : '';
    mark.style.transform = `translate(${(at % COLS) * 100}%, ${Math.floor(at / COLS) * 100}%)`;
    for (const b of $('styles').querySelectorAll('button'))
      b.setAttribute('aria-pressed', String(b.dataset.id === card.style));
    ways();
    layout();
    fade();
  }
  const root = () => $('panel').getRootNode() as Document | ShadowRoot;

  // On a phone the menu is a sheet: it follows the finger down and leaves on a flick or past a third of its height.
  function sheet(P: HTMLElement) {
    let from: number | null = null,
      by = 0,
      base = 0, // how low the sheet was when the finger came
      held = false,
      moved = false,
      trail: [time: number, y: number][] = [];
    const top = $('top');
    const hold = () => {
      held = true;
      P.style.transition = 'none';
      P.style.transform = `translateY(${by}px)`;
    };
    top.addEventListener('pointerdown', e => {
      if (!narrow() || from !== null || !e.isPrimary || (e.target as Element).closest('button')) return;
      from = e.clientY;
      held = moved = false;
      trail = [[e.timeStamp, e.clientY]];
      // Still on its way: it stops under the finger.
      by = base = calm.matches ? 0 : new DOMMatrix(getComputedStyle(P).transform).f;
      if (Math.abs(by) > 0.5) hold();
      // Above its place it has already been held back: the pull that brought it there.
      if (base < 0) base = (60 * base) / (30 + base);
    });
    top.addEventListener('pointermove', e => {
      if (from === null || !e.isPrimary) return;
      if (!moved) {
        if (Math.abs(e.clientY - from) < 8) return;
        moved = true;
        from = e.clientY;
        $<HTMLInputElement>('c-name').blur();
        top.setPointerCapture(e.pointerId); // not before, or a tap would not reach the name
        if (!held) hold();
        return;
      }
      const d = base + e.clientY - from;
      by = d > 0 ? d : ((-60 * -d) / (60 - d)) * 0.5;
      P.style.transform = `translateY(${by}px)`;
      trail.push([e.timeStamp, e.clientY]);
      trail = trail.filter(t => e.timeStamp - t[0] < 90);
    });
    const drop = (e: PointerEvent) => {
      if (from === null || !e.isPrimary) return;
      from = null;
      if (!held) return;
      held = false;
      const [t, y] = trail[0],
        v = e.type === 'pointercancel' ? 0 : (e.clientY - y) / Math.max(16, e.timeStamp - t);
      P.offsetHeight;
      P.style.transition = '';
      P.style.transform = '';
      // Caught and let go without a pull, it goes on opening.
      if (moved && (v > 0.35 || (by > P.offsetHeight / 3 && v > -0.1))) show('card');
    };
    top.addEventListener('pointerup', drop);
    top.addEventListener('pointercancel', drop);
    top.addEventListener('pointerleave', e => moved || drop(e)); // nothing holds the pointer here yet
  }

  const undo = (e?: MouseEvent) => {
    if (!past.length) return;
    const was = past.pop() as Draft,
      { card } = was.entry,
      other = card.seed !== mine().card.seed || card.style !== mine().card.style;
    env.set(was.entry, was.portrait);
    save();
    put(other ? 'form' : '');
    tools();
    if (mode === 'edit') panel(e);
  };
  // Opened or closed from the keyboard the menu appears at once, by the pointer it grows out of its button.
  const by = (keyboard: boolean) => $('panel').classList.toggle('instant', keyboard);
  const shut = (keyboard: boolean) => {
    by(keyboard);
    show('card');
    if (keyboard) $('tune').focus({ preventScroll: true });
  };
  $('roll').onclick = $('roll2').onclick = reroll;
  $('back').onclick = $('undo').onclick = undo;
  $('tune').onpointerenter = $('tune').onfocus = () => {
    void previewsReady();
  };
  $('tune').onclick = e => {
    by(e.detail === 0);
    show('edit');
    if (e.detail === 0) $('close').focus({ preventScroll: true });
  };
  $('ask').hidden = bare;
  $('keep-it').onclick = () => keep();
  $('to-hub').hidden = !env.hub;
  $('to-hub').onclick = () => env.hub?.();
  $('roll').onpointerenter = $('roll2').onpointerenter = () => foresee(rolled());
  $('back').onpointerenter = $('undo').onpointerenter = () => foresee(past.at(-1));
  $('first').onpointerenter = () => foresee(whole(auto()));
  $('close').onclick = e => shut(e.detail === 0);
  $('first').onclick = e => {
    change(auto(), 'form', undefined, []);
    panel(e);
  };
  for (const { id, label, icon, run } of env.actions ?? []) {
    const b = make('button', { type: 'button', id, innerHTML: icon, onclick: e => run(e.detail === 0) });
    b.setAttribute('aria-label', label);
    b.dataset.tip = label;
    $('tools').append(b);
  }
  let hint: Timer;
  $('tools').addEventListener('pointerover', e => {
    if ((e.target as Element).closest('button')) {
      clearTimeout(hint);
      hint = setTimeout(() => $('tools').classList.add('warm'), 380);
    }
  });
  $('tools').addEventListener('pointerleave', () => {
    clearTimeout(hint);
    $('tools').classList.remove('warm');
  });
  const typing = () => (root().activeElement as HTMLInputElement | null)?.type === 'text';
  const key = (e: KeyboardEvent) => {
    if (env.covered?.()) return;
    if (e.target instanceof HTMLTextAreaElement) return; // the title and the note on the back take their own keys
    if (e.composedPath()[0] === memo) return write(e);
    if (
      (e.metaKey || e.ctrlKey) &&
      !e.shiftKey &&
      e.code === 'KeyZ' &&
      (mode === 'card' || mode === 'edit') &&
      !typing()
    ) {
      e.preventDefault();
      e.stopPropagation();
      return undo();
    }
    if (e.key !== 'Escape' || mode === 'page') return;
    e.preventDefault();
    e.stopPropagation();
    if (mode === 'edit') shut(true);
    else close();
  };
  let ended = ''; // the key that left the note comes up somewhere else
  /** Keys in the note of a new card: neither the card nor the page under it hears them, the letters come all the same. */
  function write(e: KeyboardEvent) {
    e.stopImmediatePropagation();
    if (e.isComposing || (e.key !== 'Enter' && e.key !== 'Escape')) return;
    e.preventDefault();
    ended = e.key;
    // Enter goes on to the button. After Escape the text stays, and the next one is meant for the card.
    if (e.key === 'Enter') return $('keep-it').focus({ preventScroll: true });
    const at = root();
    memo.blur();
    if (at instanceof ShadowRoot) (at.host as HTMLElement).focus({ preventScroll: true });
  }
  const HEARD = ['keyup', 'keypress', 'beforeinput', 'input', 'paste', 'copy', 'cut'],
    hush = (e: Event) => {
      const last = e.type === 'keyup' && (e as KeyboardEvent).key === ended;
      if (last) ended = '';
      if (last || e.composedPath()[0] === memo) e.stopImmediatePropagation();
    };
  addEventListener('keydown', key, true);
  if (!bare) for (const t of HEARD) addEventListener(t, hush, true);
  const room = $('room');
  room.addEventListener('pointermove', e => {
    if (!spot) return;
    // While the hand is on a control the card lies straight: it is being looked at, not played with.
    if (['panel', 'tools', 'ask', 'kept'].some(id => $(id).contains(e.target as Node))) {
      if (stage.point([0, 0]) && mode !== 'page') run();
      return;
    }
    const r = room.getBoundingClientRect(),
      s = spot;
    // Most of the lean is reached at the edge of the card, whatever the size of the window; further away it hardly grows.
    const far = (d: number, half: number) => Math.tanh((d / half) * 1.3);
    stage.point([far(e.clientX - r.left - s.x - s.w / 2, s.w / 2), far(s.y + s.h / 2 - e.clientY + r.top, s.h / 2)]);
    if (mode !== 'page') run();
  });
  const alone = () => {
    stage.point();
    if (mode !== 'page') run();
  };
  room.addEventListener('pointerleave', alone);
  room.addEventListener('pointerup', e => {
    if (e.pointerType !== 'mouse') alone();
  });
  // The card answers a press the way its material would. In the collection an invisible button lies over it, which also turns it over.
  room.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button || up || back || away >= 0 || (mode !== 'card' && mode !== 'edit')) return;
    if (!['stage', 'turn'].includes((e.target as Element).id) || env.covered?.()) return;
    const r = room.getBoundingClientRect();
    if (stage.press(e.clientX - r.left, e.clientY - r.top)) run();
  });
  const release = () => {
    stage.release();
    if (mode !== 'page') run();
  };
  for (const t of ['pointerup', 'pointercancel']) addEventListener(t, release, true);
  addEventListener('blur', release);
  $('stage').addEventListener('webglcontextlost', e => {
    e.preventDefault();
    ready = false;
    env.failed();
  });
  // ---------- clock: runs only while something on the stage is changing ----------
  let dead = false,
    back = 0,
    slow = 0,
    late = 0,
    sharp = 1,
    fine = 1,
    on = 0;
  function run() {
    if (!on) {
      last = 0;
      on = requestAnimationFrame(tick);
    }
  }
  // While somebody else carries the card, every frame is asked for by `carry`.
  let carried = false,
    stepping = false;
  function carry(c: Carried | null, now = 0) {
    carried = !!c;
    stage.carry(c);
    if (!c) return run();
    stepping = true;
    tick(now);
    stepping = false;
  }
  function tick(now: number) {
    if (carried && !stepping) {
      on = 0;
      return;
    }
    cancelAnimationFrame(on);
    on = 0;
    const gap = last ? now - last : 16;
    last = now;
    if (!ready || dead) return;
    if (cooking && mode === 'edit' && !stage.moves() && !sized) return; // the drift can wait, the graphics card is busy with the next design
    const dt = Math.min(gap, 50) / 1000,
      began = performance.now(),
      forming = mode === 'form';
    if (mode !== 'page') {
      // A slow computer draws fewer pixels, not fewer frames: first of the moving card only, which costs nothing to change.
      late = gap > 300 || cooking ? late : gap > 21 ? late + 1 : Math.max(0, late - 0.4);
      if (late > 4 && fine > 0.55) {
        fine *= 0.8;
        late = 0;
        stage.quality(fine);
      }
      slow = gap > 300 || cooking || fine > 0.55 ? slow : gap > 40 ? slow + 1 : Math.max(0, slow - 0.3);
      if (slow > 12 && sharp > 0.5 && !forming) {
        sharp *= 0.8;
        slow = 0;
        stage.sharpness(sharp);
      }
    }
    if (back && known) {
      shown -= dt / 0.18;
      stage.veil(Math.max(0, shown) ** 2);
      if (shown <= 0) {
        show('page');
        env.closed?.();
      }
    } else if (away >= 0) {
      away += dt * 1000;
      ms += dt * 1000;
      if (away < FLIGHT) fly();
      else {
        show('page');
        env.closed?.();
      }
    } else if (back) {
      ms = Math.min(ms, TIMES.end) - dt * 1700;
      if (ms <= 0 || calm.matches) {
        back = 0;
        show('page');
        env.closed?.();
      }
    } else if (mode !== 'page') {
      if (shown < 1) {
        shown = Math.min(1, shown + dt / 0.24);
        stage.veil(1 - (1 - shown) ** 3);
      }
      // A card that is late after all is waited for just before it would show.
      const hold = mode === 'form' && cooking && pot ? appears(pot) : 0;
      ms = hold && ms <= hold ? Math.min(ms + dt * 1000, hold) : ms + dt * 1000;
      if (mode === 'form' && ms >= TIMES.end) {
        show('card');
        prepare();
      }
    }
    if (mode !== 'page') sized = false;
    const q = meter.start();
    const more = stage.frame(ms, dt, calm.matches ? 0 : now / 1000, calm.matches);
    meter.end(q, gap, performance.now() - began, forming && !back, ms);
    follow();
    sweep();
    if (again && !stage.busy() && !cooking && (mode === 'card' || mode === 'edit')) {
      again = false;
      foresee(rolled());
    }
    if (queue.length && !forming && !stage.busy()) {
      const next = queue.shift();
      Promise.resolve(next?.fn()).catch(e => console.error(e));
    }
    if (!carried && ((mode !== 'page' && (more || shown < 1 || away >= 0)) || queue.length || back))
      on ||= requestAnimationFrame(tick);
  }

  const meter = createMeter(stage.gl, $('meter'), $('stats'));
  return {
    open,
    close,
    keep,
    /** A card was made and waits to be stored. */
    get fresh() {
      return fresh || saving;
    },
    load,
    stretch,
    reload,
    show,
    later,
    thumb,
    capture,
    take,
    clear,
    carry,
    /** This card may be asked for next: it is prepared ahead. */
    expect(entry: Entry, portrait: Portrait, idle = false) {
      if (idle && (early || mode !== 'card' || stage.busy())) return;
      if (mode === 'page') measure();
      foresee({ entry, portrait }, idle);
    },
    whereabouts: stage.whereabouts,
    behind,
    side,
    /** On: the card does not lean after the pointer, only the light moves. */
    steady(on: boolean, now: boolean) {
      stage.steady(on, now);
      run();
    },
    /** Share the stage's bake with its stored picture, even during an edit. */
    async still(out: HTMLCanvasElement) {
      const order = taken;
      if (cooking) await cooking;
      if (dead || order !== taken || !live || cooking || mode === 'page' || !Objects.has(live, ...stage.face()))
        return false;
      await stage.snapshot(live, out, stage.face());
      return true;
    },
    /** Where the card lies or will lie, in pixels of the room. */
    spot(): Spot {
      if (mode === 'page') measure();
      return { ...(spot as Spot) };
    },
    /** The words beside the card need another amount of room: it glides to its new place. */
    arrange() {
      if (mode === 'page') return;
      const was = stage.face().join();
      layout();
      if (stage.face().join() !== was) put();
    },
    /** The room has changed its size. */
    resize() {
      const [w, h] = stage.face();
      measure();
      sized = true;
      const [width, height] = stage.face();
      if (mode !== 'page' && (w !== width || h !== height)) put();
    },
    wait() {
      ready = false;
    },
    get mode() {
      return mode;
    },
    dispose() {
      dead = true;
      landing();
      cancelAnimationFrame(on);
      clearTimeout(leave);
      clearTimeout(soonest);
      pictures?.then(p => p.close());
      removeEventListener('keydown', key, true);
      for (const t of HEARD) removeEventListener(t, hush, true);
      for (const t of ['pointerup', 'pointercancel']) removeEventListener(t, release, true);
      removeEventListener('blur', release);
      meter.stop();
      if (live) old.push(live);
      blind();
      if (early) old.push(early.obj);
      while (old.length) Objects.free(old.pop() as CardObject);
      Objects.dispose();
      stage.dispose();
    },
  };
}
