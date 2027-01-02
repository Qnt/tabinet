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
    more: svg(
      '<g class="solid"><circle cx="4.5" cy="10" r="1.5"/><circle cx="10" cy="10" r="1.5"/><circle cx="15.5" cy="10" r="1.5"/></g>',
    ),
    remove: svg('<path d="M4 6h12M8 6V4h4v2M5.5 6l0.7 10h7.600l0.7-10"/>'),
  },
  SHARED = 1200; // pixels of the picture a card is copied as, shadow included

export function createOpened(host: Host) {
  const { $ } = host;
  let view: CardView | null = null,
    entry: Entry | null = null,
    card: HubCard | null = null,
    neighbor: HubCard | undefined,
    turn = 0, // which opening this is
    ready = false,
    copying = false;
  /** The room under the card: for the bar, which stands where that of the collection does, and some air over it. */
  // While the menu is open the bar is out of sight and can't be measured: one row, or two in a narrow window, see hub.css.
  const words = () => (line.offsetHeight || (innerWidth <= 560 ? 100 : 52)) + 30;
  const waiting = new Map<HubCard, ReturnType<typeof setTimeout>>();

  function start(): CardView {
    if (view) return view;
    view = renderer().createCardView(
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
            // The design is changed on the front: the card turns over on its way to the place beside the menu.
            asked = null;
            back.face(document.body.hasAttribute('data-keys'));
          }
          // The window may have changed while the menu was open.
          else if (m === 'card' && view) back.spot(view.spot());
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
    );
    // Shuffle is always at hand, the rest waits on the upper floor. The row beside the card stays empty.
    line.querySelector('#acts')?.before($('back'), $('roll'));
    floor.firstElementChild?.append(...['tune', 'pack', 'pin', 'copy', 'remove'].map(id => $(id)));
    return view;
  }
  // The press that puts the list of packs away does nothing else, and so does the one that ends the writing of a title,
  // unless it is meant for the switch beside it. A press outside the bar puts the upper floor away in the same manner.
  let pressed = false,
    away = false,
    wanted = false; // Edit was pressed before the live card was there
  window.addEventListener(
    'pointerdown',
    e => {
      const at = e.target as Node,
        listed = !$('packs').hidden;
      away = !listed && raised() && view?.mode !== 'edit' && !dock.contains(at);
      pressed = listed || away || (!!written && !back.button.contains(at));
      if (away) raise(false);
    },
    true,
  );
  // Nor does it put the caret into the note or follow the address on the back.
  window.addEventListener('mousedown', e => away && e.preventDefault(), true);
  let begun = false; // the first click of a double one was on the bar too
  window.addEventListener(
    'click',
    e => {
      const at = e.target as Element,
        on = dock.contains(at);
      if (away && e.detail) e.preventDefault(); // not one from the keyboard after a press that made no click
      away = false;
      // The second half of a double click on the tile is not meant for the bar that came up in its place.
      const astray = on && e.detail > 1 && !begun;
      begun = on && !astray;
      // These work on the live card, so there is nothing for them to do before it is there.
      const early = !$('room').classList.contains('live') && at.closest('#tune, #roll, #back, #copy');
      if (!astray && !(on && early)) return;
      if (!astray && early && early.id === 'tune') wanted = true;
      e.preventDefault();
      e.stopImmediatePropagation();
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
    visit.href = c.page;
    visit.setAttribute('aria-label', `Open page, ${siteOf(c)}`);
    // The words change the title; the icon, the site and the arrow lead to the page. The day is on the back too, so a pack takes its place.
    $('plate').replaceChildren(
      way(c, 'icon', host.favicon(c, 26)),
      el(
        'div',
        {},
        titled(c),
        el(
          'p',
          {},
          way(c, 'site', siteOf(c)),
          ...(packs.length
            ? packs.map(g => el('button', { type: 'button', textContent: g.name, onclick: () => host.enter(g) }))
            : [el('span', { textContent: dayOf(c.made) })]),
        ),
      ),
    );
    back.spot(start().spot());
  }
  let written: (() => void) | null = null, // ends the writing of the title and stores it
    store: (() => void) | null = null; // only stores it: the page may be closed the next moment
  onLeave(() => store?.());
  /** The title is a button: pressed, it becomes a field in the same place. */
  function titled(c: HubCard) {
    const title = titleFor(c),
      b = el('button', { type: 'button', id: 'rename' }, el('span', { textContent: title }));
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
    oneLine(
      field,
      () => {},
      cancelled => {
        if (cancelled) field.value = was;
        end();
      },
    );
    b.replaceWith(field);
    field.focus({ preventScroll: true });
    field.select();
  }
  const siteOf = (c: HubCard) => /^(?:https?:\/\/)?(?:www\.)?([^/?#]*)/i.exec(c.page)?.[1] || c.site;
  /** More room for the pointer. The keyboard and screen readers have the arrow. */
  function way(c: HubCard, className: string, inside: Node | string) {
    const a = el('a', { className, href: c.page, target: '_blank', rel: 'noopener', tabIndex: -1 }, inside);
    a.setAttribute('aria-hidden', 'true');
    return a;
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
  // ---------- the bar ----------
  const visit = el('a', { id: 'visit', target: '_blank', rel: 'noopener', innerHTML: ICONS.go }),
    acts = el('button', { type: 'button', id: 'acts', innerHTML: ICONS.more }),
    floor = el('div', { id: 'floor', inert: true }, el('div')),
    line = el('div', { id: 'line' }, el('div', { id: 'plate' }), acts, back.button, visit),
    dock = el('div', { id: 'dock' }, floor, line);
  visit.setAttribute('aria-keyshortcuts', 'Enter');
  acts.setAttribute('aria-label', 'More for this card');
  acts.setAttribute('aria-controls', 'floor');
  acts.setAttribute('aria-expanded', 'false');
  $('about').append(dock);
  const raised = () => !floor.inert;
  function raise(up: boolean) {
    floor.inert = !up;
    dock.classList.toggle('up', up);
    acts.setAttribute('aria-expanded', String(up));
  }
  // The focus stays where it was, so that Enter still opens the page.
  acts.onmousedown = e => e.preventDefault();
  acts.onclick = e => {
    written?.();
    raise(!raised());
    if (raised() && !e.detail)
      floor.querySelector<HTMLElement>('button:not(:disabled)')?.focus({ preventScroll: true });
  };
  // Escape takes one thing away at a time. Heard before the view does.
  window.addEventListener(
    'keydown',
    e => {
      if (e.key !== 'Escape' || !card || leaving || !raised() || written || view?.mode === 'edit') return;
      if (e.isComposing || !$('packs').hidden || (e.target as Element).id === 'why') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const inside = floor.contains(document.activeElement);
      raise(false);
      if (inside) acts.focus({ preventScroll: true });
    },
    true,
  );
  const soft = (v: number) => v * v * (3 - 2 * v),
    calm = matchMedia('(prefers-reduced-motion: reduce)');

  function finish() {
    if (!leaving) return;
    leaving = false;
    wipe();
  }
  /** `stay`: the next card takes the place of this one, and the floor stays as the person left it. */
  function wipe(stay = false) {
    written?.();
    back.clear();
    if (!stay) raise(false);
    seen = deep = turned = 0;
    asked = null;
    free = ready = wanted = false;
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
        const stay = !leaving;
        leaving = false;
        wipe(stay);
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
      wanted = false;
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
          if (wanted) $('tune').click();
          wanted = false;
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
      about();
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
      back.spot(start().spot());
    },
  };
}
