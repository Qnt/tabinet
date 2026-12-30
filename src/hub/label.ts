// The title of the card under the pointer or chosen with the arrow keys. The grid itself has no captions; this one label serves them all.
interface Host<T> {
  $<E extends HTMLElement = HTMLElement>(id: string): E;
  /** Nothing is going on that the title would be in the way of. */
  free(card: T): boolean;
  words(card: T): { title: string; site: string };
  /** The middle of the card at this moment and the width it is going to have. */
  at(card: T): { x: number; y: number; w: number };
  /** The edges of the grid, the height of the window and the bar at its bottom, if it is there. */
  room(): { left: number; right: number; bottom: number; bar: DOMRect | null };
}

const REST = 350, // the pointer stays on a card before the first title
  SOON = 300, // the next one comes at once for so long after the last
  GAP = 8, // to the card and to the bar
  CROSSING = 100; // the way over the gap between two cards

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function createLabel<T>({ $, free, words, at, room }: Host<T>) {
  const box = $('title');
  let shown: T | null = null,
    next: T | null = null, // its time has not come yet
    leaving = false,
    timer: ReturnType<typeof setTimeout> | undefined,
    gone = Number.NEGATIVE_INFINITY,
    w = 0,
    h = 0,
    place: ReturnType<typeof room>,
    was = '';
  function wait(fn: (() => void) | null, ms = 0) {
    clearTimeout(timer);
    leaving = false;
    if (fn) timer = setTimeout(fn, ms);
  }
  /** `rest`: the next title waits for the pointer to rest again. */
  function hide(rest = false) {
    wait(null);
    if (rest) gone = Number.NEGATIVE_INFINITY;
    else if (shown) gone = performance.now();
    shown = next = null;
    box.hidden = true;
    box.classList.remove('now');
  }
  function show(card: T, now: boolean) {
    wait(null);
    shown = card;
    next = null;
    const { title, site } = words(card);
    $('titlename').textContent = title;
    // The site is not said twice when it is the title already.
    const other = same(site, title) ? '' : site;
    $('titlesite').textContent = other;
    $('titlesite').hidden = !other;
    box.classList.toggle('now', now);
    // No wider than its card, unless the card is very small.
    box.style.maxWidth = `min(${Math.min(300, Math.max(220, at(card).w))}px, 100vw - 20px)`;
    box.hidden = false;
    // Measured once, not on every frame.
    ({ width: w, height: h } = box.getBoundingClientRect());
    place = room();
    was = '';
    follow();
  }
  /** Under the card, wherever it is on its way. Where there is no room it moves up over its own card, never to a neighbor. */
  function follow() {
    if (!shown) return;
    if (!free(shown)) return hide();
    const c = at(shown),
      { left, right, bottom, bar } = place,
      x = Math.max(left, Math.min(right - w, c.x - w / 2)),
      low = bar && x < bar.right + GAP && x + w > bar.left - GAP ? bar.top - GAP : bottom - 10,
      y = Math.max(10, Math.min(c.y + c.w * 0.6 + GAP, low - h)),
      to = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    if (to !== was) box.style.transform = was = to;
  }
  return {
    hide: () => hide(),
    /** The list is being scrolled. */
    scrolled: () => hide(true),
    follow,
    /** The window has another size. */
    fit: () => shown && show(shown, true),
    /** The pointer is on this card, or on none. */
    look(card: T | null) {
      if (card && !free(card)) return hide();
      if (!card) {
        if (!shown) hide();
        else if (!leaving) {
          wait(hide, CROSSING);
          leaving = true;
        }
      } else if (card === shown) wait(null);
      else if (shown || performance.now() - gone < SOON) show(card, true);
      else if (card !== next) {
        next = card;
        wait(() => (free(card) ? show(card, false) : hide()), REST);
      }
    },
    /** Asked for with the keyboard: at once. */
    name: (card: T) => (free(card) ? show(card, true) : hide()),
  };
}
