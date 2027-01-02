// One card of the collection, opened: the same live card, buttons and menu that a person sees over a site.
import type { Entry } from '../card/entry';
import { make as el } from '../card/rows';
import type { CardView } from '../card/view';
import { BACKS } from '../engine/backs';
import { renderer } from '../engine/resources';
import type { Portrait, Style } from '../engine/types';
import { callOf, type Group, TITLE_MAX, titleFor } from '../store/cards';
import { createBack } from './back';
import { oneLine, onLeave } from './field';
import { SHARP, WIDE } from './painter';
import { dayOf, type HubCard } from './source';

interface Host {
  $<T extends HTMLElement = HTMLElement>(id: string): T;
  favicon(card: HubCard, size: number): HTMLElement;
  groups(card: HubCard): Group[];
  save(card: HubCard, entry: Entry, portrait: Portrait): void;
  /** The person's note, with its time, was changed. */
  note(card: HubCard): void;
  /** The title that the person gave the card, with its time, was changed. */
  rename(card: HubCard): void;
  /** A still picture of the changed design is ready. */
  redrawn(card: HubCard, picture: HTMLCanvasElement): void;
  bundle(card: HubCard, from: HTMLElement): void;
  /** Pins the card or takes the pin out; `refresh` comes after it. */
  pin(card: HubCard): void;
  remove(card: HubCard): void;
  enter(group: Group): void;
  wake(): void;
  closed(): void;
  /** Something went wrong. */
  tell(text: string): void;
  /** For people who listen to the page. */
  say(text: string): void;
}

const svg = (path: string) => `<svg viewBox="0 0 20 20" aria-hidden="true">${path}</svg>`,
  ICONS = {
    go: svg('<path d="M6 14 14 6M7.5 6H14v6.5"/>'),
    pack: svg('<rect x="4.5" y="3.5" width="11" height="13" rx="1.8"/><path d="M3 10h14"/>'),
    pin: svg('<path d="M7 3.5h6M8 3.5v4.7L5.5 11.5h9L12 8.2V3.5M10 11.5V17"/>'),
    copy: svg(
      '<rect x="7" y="7" width="9.5" height="9.5" rx="1.8"/><path d="M13 7V5.3A1.8 1.8 0 0 0 11.2 3.5H5.3A1.8 1.8 0 0 0 3.5 5.3v5.9A1.8 1.8 0 0 0 5.3 13H7"/>',
    ),
    done: svg('<path d="m4 10.5 4 4 8-9"/>'),
    remove: svg('<path d="M4 6h12M8 6V4h4v2M5.5 6l0.7 10h7.600l0.7-10"/>'),
  },
  SHARED = 1200; // pixels of the picture a card is copied as, shadow included

/** An address as people write it. */
const decode = (path: string) => {
  try {
    return decodeURI(path);
  } catch {
    return path;
  }
};

export function createOpened(host: Host) {
  const { $ } = host;
  let view: CardView | null = null,
    entry: Entry | null = null,
    card: HubCard | null = null,
    neighbor: HubCard | undefined,
    turn = 0, // which opening this is
    ready = false,
    copying = false;
  let kept = 0; // the room the words have now
  // Two lines of the title, the address, the switch of the sides and the packs.
  // In a low and wide window the switch lies beside the card, see hub.css.
  const words = () =>
    (card && host.groups(card).length ? 162 : 127) +
    (innerHeight <= 480 && innerWidth >= 545 ? 0 : innerWidth <= 760 ? 53 : 45);
  const waiting = new Map<HubCard, ReturnType<typeof setTimeout>>();

  function start(): CardView {
    return (view ??= renderer().createCardView(
      {
        $,
        portrait: () => (card as HubCard).portrait,
        fresh: () => (card as HubCard).portrait,
        made: () => undefined,
        get: () => entry,
        set(e, portrait) {
          entry = e;
          if (card) {
            host.save(card, e, portrait);
            later(card);
          }
        },
        // The view writes into the entry that it got.
        save() {
          if (card && entry) {
            host.save(card, entry, card.portrait);
            later(card);
          }
        },
        changed() {
          // Opening or resizing an unchanged card needs no new stored picture.
          if (free) back.rest();
        },
        mode(m) {
          document.body.classList.toggle('tuning', m === 'edit');
          if (m === 'edit') {
            // The design is changed on the front, also when the card was just asked to turn.
            asked = null;
            back.front();
          }
          if (free) back.rest();
        },
        covered: () => !$('packs').hidden || pressed || leaving,
        failed: host.closed,
        words,
        leave: host.closed,
        actions: [
          { id: 'pack', label: 'Add to pack', icon: ICONS.pack, run: () => card && host.bundle(card, $('pack')) },
          { id: 'pin', label: 'Pin', icon: ICONS.pin, run: () => card && host.pin(card) },
          { id: 'copy', label: 'Copy picture', icon: ICONS.copy + ICONS.done, run: copy },
          { id: 'remove', label: 'Delete', icon: ICONS.remove, run: () => card && host.remove(card) },
        ],
      },
      { bare: true },
    ));
  }
  // The press that puts the list of packs away does nothing else, and so does the one that ends the writing of a title,
  // unless it is meant for the switch right under it.
  let pressed = false;
  window.addEventListener(
    'pointerdown',
    e => {
      pressed = !$('packs').hidden || (!!written && !back.button.contains(e.target as Node));
    },
    true,
  );
  window.addEventListener('click', () => {
    pressed = false;
  });
  let shown: ReturnType<typeof setTimeout> | undefined;
  /** The button itself says that it has worked. */
  function copied(yes: boolean) {
    $('copy').classList.toggle('copied', yes);
    $('copy').dataset.tip = yes ? 'Picture copied' : 'Copy picture';
  }
  // The picture is drawn from the design as it is now, also after the card or the page has moved on.
  function copy(keyboard = false) {
    if (copying || !card || !entry) return;
    const clip = navigator.clipboard;
    if (!clip?.write || typeof ClipboardItem === 'undefined') {
      host.tell('Couldn’t copy the picture');
      return;
    }
    copying = true;
    clearTimeout(shown);
    $('copy').classList.toggle('instant', keyboard);
    copied(false);
    $('copy').setAttribute('aria-busy', 'true');
    const design = structuredClone(entry.card),
      portrait = card.portrait,
      cv = document.createElement('canvas'),
      shot = (async () => {
        try {
          if (!(await start().capture(cv, portrait, design, SHARED))) throw new Error('No picture');
          const blob = await new Promise<Blob | null>(done => cv.toBlob(done, 'image/png'));
          if (!blob) throw new Error('No picture');
          return blob;
        } finally {
          cv.width = cv.height = 0;
        }
      })();
    let written: Promise<void> | null = null;
    try {
      written = clip.write([new ClipboardItem({ 'image/png': shot })]);
    } catch {
      /* reported below */
    }
    Promise.allSettled([shot, written ?? Promise.resolve()]).then(([made, sent]) => {
      const ok = !!written && made.status === 'fulfilled' && sent.status === 'fulfilled';
      copying = false;
      $('copy').removeAttribute('aria-busy');
      if (!ok) return host.tell('Couldn’t copy the picture');
      host.say('Picture copied');
      copied(true);
      shown = setTimeout(() => copied(false), 1600);
    });
  }
  // The still picture for the grid is made when the hand has rested for a moment.
  function later(c: HubCard) {
    clearTimeout(waiting.get(c));
    waiting.set(
      c,
      setTimeout(() => {
        waiting.delete(c);
        draw(c).catch(e => console.error(e));
      }, 260),
    );
  }
  /** Cards whose new still picture is being drawn. */
  const drawing = new Set<HubCard>();
  async function draw(c: HubCard) {
    drawing.add(c);
    try {
      const [w, h] = SHARP,
        shot = document.createElement('canvas'),
        out = document.createElement('canvas'),
        design = c.card;
      shot.width = w * 2;
      shot.height = h * 2;
      // The open card is there already, only smaller; any other one is made for the picture.
      if (c !== card || !(await start().still(shot))) {
        if (c.card !== design) return;
        await start().thumb(shot, c.portrait, design, w / WIDE / 2);
      }
      if (c.card !== design) return; // changed again, another picture is on its way
      out.width = w;
      out.height = h;
      const x = out.getContext('2d') as CanvasRenderingContext2D;
      x.imageSmoothingQuality = 'high';
      x.drawImage(shot, 0, 0, w, h);
      host.redrawn(c, out);
    } finally {
      drawing.delete(c);
    }
  }
  function about() {
    if (!card) return;
    const c = card,
      packs = host.groups(c),
      pin = $('pin');
    pin.dataset.tip = c.pinned ? 'Unpin' : 'Pin';
    pin.setAttribute('aria-label', pin.dataset.tip);
    pin.classList.toggle('in', !!c.pinned);
    $('about').replaceChildren(
      titled(c),
      // The way to the page is no button among the others: it is the address of the card itself.
      el('p', {}, link(c), el('span', { textContent: dayOf(c.made) })),
      back.button,
      ...(packs.length
        ? [
            el(
              'p',
              {},
              ...packs.map(g => el('button', { type: 'button', textContent: g.name, onclick: () => host.enter(g) })),
            ),
          ]
        : []),
    );
    place();
  }
  let written: (() => void) | null = null, // ends the writing of the title and stores it
    store: (() => void) | null = null; // only stores it: the page may be closed the next moment
  onLeave(() => store?.());
  /** The title is a button: pressed, it becomes a field in the same place. */
  function titled(c: HubCard) {
    const title = titleFor(c),
      b = el('button', { type: 'button', id: 'rename', title: 'Edit title' }, el('span', { textContent: title }));
    b.onclick = e => retitle(c, b, e.detail === 0);
    b.setAttribute('aria-label', `${title}, edit title`);
    return el('strong', {}, b);
  }
  function retitle(c: HubCard, b: HTMLElement, keyboard: boolean) {
    const was = titleFor(c),
      field = el('textarea', { id: 'retitle', rows: 1, value: was, spellcheck: false, placeholder: c.title });
    field.maxLength = Math.max(TITLE_MAX, was.length);
    field.autocomplete = 'off';
    field.setAttribute('aria-label', 'Title');
    field.setAttribute('enterkeyhint', 'done');
    // As high as its words, up to two lines like the title itself; on a phone it grows upwards.
    const fit = () => {
      field.style.height = 'auto';
      field.style.height = `${field.scrollHeight}px`;
      place();
    };
    const put = () => {
      const next = callOf(c, field.value);
      if (next) host.rename(Object.assign(c, next));
    };
    const end = () => {
      if (written !== end) return;
      written = store = null;
      const back = document.activeElement === field && keyboard;
      put();
      if (card !== c) return;
      about();
      if (back) $('rename').focus({ preventScroll: true });
    };
    written = end;
    store = put;
    field.onblur = end;
    oneLine(field, fit, cancelled => {
      if (cancelled) field.value = was;
      end();
    });
    b.replaceWith(field);
    fit();
    field.focus({ preventScroll: true });
    field.select();
  }
  function link(c: HubCard) {
    const [, host_, path] = /^(?:https?:\/\/)?(?:www\.)?([^/?#]*)(.*)$/i.exec(c.page) ?? ['', c.site, ''],
      go = el('i', { innerHTML: ICONS.go }),
      a = el(
        'a',
        { id: 'visit', href: c.page, target: '_blank', rel: 'noopener', title: 'Enter' },
        host.favicon(c, 18),
        el('span', {}, el('b', { textContent: host_ }), decode(path).replace(/\/$/, '')),
        go,
      );
    a.setAttribute('aria-label', `Open page, ${host_}`);
    a.setAttribute('aria-keyshortcuts', 'Enter');
    return a;
  }
  // Under the card; on a phone, where the buttons are under the card, above it.
  function place() {
    if (!card) return;
    const s = start().spot(),
      A = $('about'),
      above = innerWidth <= 760;
    kept = words();
    back.spot(s);
    A.style.top = above ? `${Math.max(12, s.y - A.offsetHeight - 14)}px` : `${s.y + s.h + 18}px`;
  }
  // While the card glides to another place the words stay at its edge.
  let following = 0;
  function follow() {
    cancelAnimationFrame(following);
    const A = $('about'),
      until = performance.now() + 1500,
      step = () => {
        A.style.translate = '';
        if (!card || !free || !view || performance.now() > until) return;
        const s = view.spot(),
          { y, w } = view.whereabouts(),
          off = innerWidth <= 760 ? y - w * 0.6 - s.y : y + w * 0.6 - s.y - s.h;
        if (Math.abs(off) < 0.3) return;
        A.style.translate = `0 ${off.toFixed(1)}px`;
        following = requestAnimationFrame(step);
      };
    step();
  }
  // ---------- from the tile to the live card and back ----------
  // The live card appears over the tile looking exactly like it, wherever the tile is on its way; only then it gets its
  // depth and turn. On the way back the same happens in reverse order.
  const SEEN = 0.16,
    DEEP = 0.45,
    FLAT = 0.16,
    GONE = 0.14; // seconds
  let seen = 0, // how much of the live card is seen, and how much of its depth it has
    deep = 0,
    free = false, // it moves by itself
    leaving = false,
    since = 0,
    turned = 0, // the back was up when it was put away
    asked: 'still' | 'moving' | null = null; // to be turned over as soon as it lies still, without motion or with it
  const back = createBack({
    $,
    note: host.note,
    close: host.closed,
    covered: () => pressed,
    press: over,
  });
  function over({ detail }: { detail: number }) {
    written?.();
    if (free) return back.flip(!detail);
    // The second half of a double click on the tile is not meant for the switch that came up in its place.
    if (leaving || detail > 1) return;
    asked = asked ? null : detail ? 'moving' : 'still';
    back.wait(!!asked);
  }
  const soft = (v: number) => v * v * (3 - 2 * v),
    calm = matchMedia('(prefers-reduced-motion: reduce)');

  function finish() {
    if (!leaving) return;
    leaving = false;
    wipe();
  }
  function wipe() {
    written?.();
    back.clear();
    seen = deep = turned = 0;
    asked = null;
    free = ready = false;
    card = null;
    neighbor = undefined;
    entry = null;
    view?.carry(null);
    view?.clear();
    $('room').hidden = true;
    $('room').classList.remove('live', 'leaving');
  }
  return {
    spot: () => start().spot(),
    /** Ahead of the first opening: the place for the live card, or with `style` this material. */
    warm(style?: Style) {
      if (style) return renderer().warm(style);
      start().spot();
    },
    /** The person is about to open this card. */
    expect(c: HubCard) {
      // On its way back it is still here and can turn around.
      if (!view || (card && (!leaving || card === c))) return;
      renderer().slices(true);
      view.expect({ card: c.card, pins: [...(c.pins ?? [])], v: c.v }, c.portrait);
    },
    /** How much of the tile is still needed under the live card, and how much of its shadow. */
    tile: () => ({ on: seen < 1, shadow: 1 - soft(seen) }),
    /** Something is on the stage, or on its way there or back. */
    busy: () => !!card,
    finish,
    open(c: HubCard, next?: HubCard) {
      // Asked for again on its way back: it turns around where it is.
      if (leaving && ready && card === c && entry?.card === c.card) {
        leaving = false;
        turn++;
        neighbor = next;
        $('room').classList.remove('leaving');
        $('about').hidden = false;
        about();
        host.wake();
        return;
      }
      if (card) {
        leaving = false;
        wipe();
      }
      card = c;
      neighbor = next;
      entry = { card: c.card, pins: [...(c.pins ?? [])], v: c.v };
      // The tile is on its way: the live card is made in smaller pieces, so that they do not get in its way.
      renderer().slices(true);
      $('stage').style.opacity = '0';
      $('room').hidden = false;
      $('about').hidden = false;
      const v = start(),
        me = ++turn;
      back.open(c, v);
      about();
      v.take().then(there => {
        if (!there || me !== turn) return;
        ready = true;
        host.wake();
      });
    },
    /** The card goes back to the list; `frame` ends it. Gives the place it starts from if that is not where the tile is. */
    close() {
      written?.();
      asked = null;
      // From the back it leaves as the second half of a turn.
      turned = Math.min(1.2, back.front());
      if (calm.matches) turned = 0;
      const from = free ? (view?.whereabouts() ?? null) : null;
      turn++;
      renderer().slices(false);
      $('about').hidden = true;
      if (!seen) {
        wipe();
        return null;
      }
      leaving = true;
      free = false;
      since = performance.now();
      $('room').classList.remove('live');
      $('room').classList.add('leaving');
      if (card && waiting.has(card)) {
        clearTimeout(waiting.get(card));
        waiting.delete(card);
        draw(card).catch(e => console.error(e));
      }
      return from;
    },
    /** Called on every frame of the list with the place of the tile, `far` pixels from its goal. True: more frames are needed. */
    frame(at: { x: number; y: number; w: number; a: number }, far: number, dt: number, now: number): boolean {
      if (!card) return false;
      if (!ready && !leaving) {
        // The tile has arrived, there is nothing left to disturb.
        if (far < 12) renderer().slices(false);
        return false;
      }
      if (free) return false;
      const by = (time: number) => (calm.matches ? 1 : dt / time);
      if (leaving) {
        if (deep > 0) deep = Math.max(0, deep - by(FLAT));
        // A design that was changed a moment ago waits for its new still picture, but not for long.
        else if (!drawing.has(card) || now - since > 700) seen = Math.max(0, seen - by(GONE));
        if (!seen) {
          finish();
          return true;
        }
      } else {
        if (far < 12 && !$('room').classList.contains('live')) {
          renderer().slices(false);
          $('room').classList.add('live');
        }
        turned = Math.max(0, turned - 3 * by(DEEP));
        if (seen < 1) seen = Math.min(1, seen + by(SEEN));
        else if (deep < 1) deep = Math.min(1, deep + by(DEEP));
        else if (far < 0.3 && !turned) {
          free = true;
          $('stage').style.opacity = '';
          view?.carry(null);
          // Its back may be asked for now: the shader is compiled beside everything else, the back itself is made while the hand rests on the card.
          renderer().warm(card.card.style, BACKS[card.card.style]);
          back.rest();
          if (asked) back.flip(asked === 'still');
          asked = null;
          // Wait for the transition, even when the first card took a long time to bake.
          const next = neighbor,
            me = turn;
          if (next)
            setTimeout(() => {
              if (me !== turn || leaving || back.up() || document.hidden) return;
              view?.expect({ card: next.card, pins: [...(next.pins ?? [])], v: next.v }, next.portrait, true);
            }, 180);
          return true;
        }
      }
      $('stage').style.opacity = String(soft(seen) * at.a);
      view?.carry({ x: at.x, y: at.y, w: at.w / WIDE, flat: 1 - soft(deep), turn: turned * soft(deep) }, now);
      return true;
    },
    /** The packs of the open card, or their names, have changed. */
    refresh() {
      if (!card) return;
      written?.();
      if (words() === kept) return about();
      const was = view?.spot();
      if (free && !back.up() && !calm.matches) view?.arrange();
      else view?.resize();
      about();
      back.size();
      if (was && was.y !== view?.spot().y) follow();
    },
    /** To the page of the open card. */
    visit() {
      if (view?.mode !== 'edit' && $('packs').hidden) $('visit')?.click();
    },
    /** The same as a press on the switch, from the keyboard. */
    turn() {
      if (view?.mode !== 'edit' && $('packs').hidden) over({ detail: 0 });
    },
    /** The arrow keys are free to go to the next card: no menu, list or field needs them. */
    still: () => view?.mode !== 'edit' && $('packs').hidden && !written,
    draw,
    size() {
      if (!card) return;
      view?.resize();
      back.size();
      place();
    },
  };
}
