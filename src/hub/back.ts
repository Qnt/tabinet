// The back of the opened card, where a person writes a note about the page.
// Both sides are drawn by the engine in the material of the card and change places while it stands on its edge.
// What is written there is HTML that lies exactly over the picture and turns with it.
import { make as el } from '../card/rows';
import type { CardView } from '../card/view';
import { BACKS } from '../engine/backs';
import { NOTE_MAX, noteOf } from '../store/cards';
import { oneLine, onLeave } from './field';
import { hand } from './hand';
import { dayOf, type HubCard } from './source';

interface Host {
  $<T extends HTMLElement = HTMLElement>(id: string): T;
  /** The note, with its time, was changed. */
  note(card: HubCard): void;
  /** A press beside the card. */
  close(): void;
  /** The press only puts a list away. */
  covered(): boolean;
  /** The switch was pressed; without a pointer the card turns without motion. */
  press(e: MouseEvent): void;
}

const TURN = 420, // milliseconds for the whole way
  PAUSE = 420, // the hand rests, the note is stored
  FOCAL = 0.5 / Math.tan((21 * Math.PI) / 180), // the camera of the stage sees 42 degrees
  EDGE = Math.PI / 2,
  // Letters of the note as a share of the card's width: a long one is written smaller.
  SIZES = [0.07, 0.062, 0.054, 0.047];

export function createBack({ $, note, close, covered, press }: Host) {
  const room = $('room'),
    stage = $('stage'),
    why = el('textarea', { id: 'why', rows: 1, maxLength: NOTE_MAX, placeholder: 'Add a note' }),
    link = el('a', { id: 'back-link', target: '_blank', rel: 'noopener' }),
    date = el('span', { id: 'back-date' }),
    foot = el('div', { id: 'back-foot' }, link, date),
    face = el('div', { id: 'back-card' }, why, foot),
    side = el('div', { id: 'back-side', hidden: true }, face),
    // Both sides by name in the bar, the one that is up is marked. The whole of it is one button.
    button = el(
      'button',
      { id: 'turn', type: 'button' },
      el('em'),
      el('span', { textContent: 'Front' }),
      el('span', { textContent: 'Back' }),
    ),
    calm = matchMedia('(prefers-reduced-motion: reduce)'),
    mouse = matchMedia('(hover: hover) and (pointer: fine)');
  why.autocomplete = 'off';
  why.setAttribute('aria-label', 'Note');
  why.setAttribute('enterkeyhint', 'done');
  button.setAttribute('aria-keyshortcuts', 'Space');
  room.append(side);

  let card: HubCard | null = null,
    view: CardView | null = null,
    angle = 0, // 0 is the front, PI the back
    goal = 0,
    large = 1, // letters of this material beside the usual ones
    asked = 0, // the back is being made for this press
    due = false, // pressed before the card lay still
    spot = { x: 0, y: 0, w: 0, h: 0 }, // the card at rest
    presses = 0,
    from = 0,
    speed = 0, // radians per millisecond when the turn began
    began = 0,
    span = 1,
    frame = 0,
    wait: ReturnType<typeof setTimeout> | undefined,
    before = '', // the note as it was when the field was entered
    placed = '';

  function name() {
    const back = !!(goal || asked || due);
    // The words on it come first, for people who call it by them.
    button.setAttribute('aria-label', `Front Back, ${back ? 'turn back' : 'turn over'}`);
    button.classList.toggle('over', back);
  }
  /** The note gets the largest letters that leave room for the address and the date, and scrolls only if none do. */
  function fit() {
    if (side.hidden) return;
    const c = getComputedStyle(face),
      w = face.offsetWidth,
      free = face.clientHeight - parseFloat(c.paddingTop) - parseFloat(c.paddingBottom) - foot.offsetHeight - w * 0.05;
    why.style.height = 'auto';
    for (const k of SIZES) {
      why.style.fontSize = `${w * k * large}px`;
      if (why.scrollHeight <= free) break;
    }
    // An empty line is still large enough for a finger.
    why.style.height = `${Math.min(Math.max(why.scrollHeight, 44), free)}px`;
  }
  /** Exactly over the front. */
  function place() {
    if (!view) return;
    const { x, y, w } = view.whereabouts(),
      high = room.clientHeight || innerHeight,
      now = [x, y, w, high].join();
    if (now === placed) return;
    placed = now;
    side.style.perspective = `${high * FOCAL}px`;
    face.style.setProperty('--w', `${w}px`);
    face.style.left = `${x - w / 2}px`;
    face.style.top = `${y - w * 0.6}px`;
    fit();
  }
  const family = (font: string) => `"${font}", "Golos Text", system-ui, sans-serif`;
  function dress(c: HubCard) {
    const { font, size, pad, cut, ink, soft, hint } = hand(c.card);
    large = size;
    face.style.fontFamily = family(font);
    face.dataset.cut = cut ?? '';
    for (const [k, v] of Object.entries({ ink, soft, hint, large: size, top: pad[0], side: pad[1], low: pad[2] }))
      face.style.setProperty(`--${k}`, String(v));
    link.href = c.page;
    link.textContent = c.page.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
    date.textContent = `Saved ${dayOf(c.made)}`;
    if (document.activeElement !== why) why.value = c.note ?? '';
  }
  /** What is written is stored at once. */
  function save() {
    clearTimeout(wait);
    if (!card) return;
    const next = noteOf(card, why.value);
    if (next) note(Object.assign(card, next));
  }
  /** False: the back is gone, as the design has changed on the way. */
  function show(back: boolean) {
    if (side.hidden !== back) return true;
    if (view?.side(back) === false) return false;
    if (!back && document.activeElement === why) why.blur();
    side.hidden = !back;
    stage.inert = back;
    room.classList.toggle('back-up', back);
    // Shuffle is seen on the front only. Its place stays, so that a second press does not land on another button. Edit turns the card itself.
    for (const id of ['back', 'roll']) $<HTMLButtonElement>(id).disabled = back;
    fit();
    return true;
  }
  function lay(a: number, now: number) {
    if (!show(a >= EDGE)) return false;
    angle = a;
    const turn = a >= EDGE ? a - Math.PI : a;
    if (a >= EDGE) {
      place();
      face.style.transform = turn ? `rotateY(${turn.toFixed(5)}rad)` : '';
    }
    if (turn) view?.carry({ ...view.whereabouts(), flat: 0, turn }, now);
    return true;
  }
  function land() {
    if (!lay(goal, 0)) return void front();
    speed = 0;
    if (!goal) view?.steady(false, calm.matches);
    view?.carry(null);
    // The caret says that one can write here. On a phone it would bring up the keyboard.
    if (goal && !why.value && mouse.matches) why.focus({ preventScroll: true });
  }
  function step(now: number) {
    const p = Math.max(0, Math.min(1, (now - began) / span)),
      // A curve that starts with the speed the card already has, so a turn changes its mind without a stop.
      a =
        (2 * p ** 3 - 3 * p ** 2 + 1) * from +
        (p ** 3 - 2 * p ** 2 + p) * speed * span +
        (3 * p ** 2 - 2 * p ** 3) * goal;
    if (p === 1) return land();
    if (!lay(Math.max(0, Math.min(Math.PI, a)), now)) return turn(false); // back to the front
    frame = requestAnimationFrame(step);
  }
  /** How fast it turns at this moment. */
  function pace(now: number) {
    const p = (now - began) / span;
    if (!frame || p <= 0 || p >= 1) return 0;
    return (
      ((6 * p ** 2 - 6 * p) * from) / span + (3 * p ** 2 - 4 * p + 1) * speed + ((6 * p - 6 * p ** 2) * goal) / span
    );
  }
  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
  }
  /** The front is up again, at once. Gives the angle the card was at. */
  function front() {
    save();
    const was = angle;
    stop();
    goal = speed = asked = 0;
    due = false;
    lay(0, 0);
    if (was) view?.carry(null);
    view?.steady(false, true);
    name();
    return was;
  }

  why.addEventListener('focus', () => {
    before = why.value;
  });
  oneLine(
    why,
    () => {
      fit();
      clearTimeout(wait);
      wait = setTimeout(save, PAUSE);
    },
    cancelled => {
      if (cancelled) why.value = before;
      save();
      button.focus({ preventScroll: true });
    },
  );
  why.addEventListener('blur', () => {
    save();
    if (card) why.value = card.note ?? '';
    fit();
  });
  onLeave(save);
  // The design is out of sight now, so its undo waits.
  window.addEventListener(
    'keydown',
    e => {
      if (side.hidden || e.target === why || e.code !== 'KeyZ' || !(e.metaKey || e.ctrlKey)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    },
    true,
  );
  let pressed: EventTarget | null = null; // letters can be selected up to beyond the edge of the card
  side.addEventListener('pointerdown', e => {
    pressed = e.target;
  });
  side.addEventListener('click', e => {
    if (e.target !== pressed || covered() || e.target !== side) return;
    // In the middle of a turn the card is narrow, but its whole place still belongs to it.
    const { x, y, w, h } = spot;
    if (e.clientX < x || e.clientX > x + w || e.clientY < y || e.clientY > y + h) close();
  });
  // The other side is made when the card lies still with the hand over the switch, so that the press finds it ready.
  // For a card that is only passed by, nothing is made.
  let lies = false,
    soon: ReturnType<typeof setTimeout> | undefined;
  function rest() {
    lies = true;
    clearTimeout(soon);
    soon = setTimeout(() => {
      if (document.body.classList.contains('tuning')) return;
      if (!mouse.matches || button.matches(':hover')) ready();
    }, 160);
  }
  button.addEventListener('pointerenter', () => lies && void ready());
  for (const e of ['pointerdown', 'focus']) button.addEventListener(e, () => void ready());
  // The focus stays where it was, so that Enter still opens the page.
  button.addEventListener('mousedown', e => e.preventDefault());
  button.addEventListener('click', e => {
    if (!covered()) press(e);
  });

  function ready() {
    if (!card || !view) return Promise.resolve(false);
    // The letters of the design as it is now. If they come after the turn, the note is measured again.
    document.fonts.load(`500 16px ${family(hand(card.card).font)}`, 'aя').then(fit, () => {});
    return view.behind(BACKS);
  }
  function turn(now: boolean) {
    if (!card || !view) return;
    const time = performance.now();
    speed = pace(time);
    stop();
    if (!goal) {
      dress(card);
      view.steady(true, now || calm.matches);
    }
    from = angle;
    goal = goal ? 0 : Math.PI;
    name();
    if (now || calm.matches) {
      land();
      if (goal) why.focus({ preventScroll: true });
      return;
    }
    began = time;
    span = Math.max(240, (TURN * Math.abs(goal - from)) / Math.PI);
    frame = requestAnimationFrame(step);
  }

  return {
    button,
    /** It will be turned as soon as it lies still. */
    wait(on: boolean) {
      due = on;
      name();
    },
    open(c: HubCard, v: CardView) {
      front();
      card = c;
      view = v;
      placed = '';
      dress(c);
      name();
    },
    /** The card has come to rest, or has a new design. */
    rest,
    /** `now`: without motion. */
    flip(now = false) {
      due = false;
      save();
      if (goal) return turn(now);
      if (asked) {
        asked = 0; // pressed again before the back was there
        return name();
      }
      const me = (asked = ++presses);
      name();
      ready().then(there => {
        if (me !== asked) return;
        asked = 0;
        if (there) turn(now);
        else name();
      });
    },
    front,
    /** The front is wanted, whatever was asked before. */
    face(now = false) {
      due = false;
      save();
      asked = 0;
      if (now) front();
      else if (goal) turn(false);
      else name();
    },
    /** It shows its back, or is on its way there. */
    up: () => goal > 0 || angle > 0,
    /** Where the card lies at rest. */
    spot(at: typeof spot) {
      spot = at;
    },
    clear() {
      front();
      lies = false;
      clearTimeout(soon);
      card = null;
    },
    size() {
      placed = '';
      if (!side.hidden) place();
    },
  };
}
