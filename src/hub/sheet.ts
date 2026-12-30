import type { Hub } from './hub';

/** A sheet over the darkened page. `close` is called for Escape and for a press beside it. */
export function createSheet(hub: Hub, sheet: HTMLElement, close: () => void) {
  let from: HTMLElement | null = null;
  // The collection behind the sheet would search or delete.
  const keys = (e: KeyboardEvent) => {
    if (sheet.hidden) return;
    e.stopImmediatePropagation();
    if (e.key === 'Escape') close();
    if (e.key !== 'Tab') return;
    const list = [...sheet.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')].filter(b => b.offsetParent),
      at = list.indexOf(document.activeElement as HTMLButtonElement),
      to = e.shiftKey ? (at <= 0 ? list.at(-1) : null) : at < 0 || at === list.length - 1 ? list[0] : null;
    if (!to) return;
    e.preventDefault();
    to.focus();
  };
  window.addEventListener('keydown', keys, true);
  window.addEventListener(
    'pointerdown',
    e => {
      if (sheet.hidden || sheet.contains(e.target as Element)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      close();
    },
    true,
  );
  return {
    /** `button` has opened it and gets the focus back. */
    open(button: HTMLElement, first: HTMLElement) {
      from = button;
      hub.shut();
      hub.hush(); // it would lie over the buttons
      sheet.hidden = false;
      document.body.classList.add('importing');
      first.focus({ preventScroll: true });
    },
    shut(to = from) {
      if (sheet.hidden) return;
      sheet.hidden = true;
      document.body.classList.remove('importing');
      to?.focus({ preventScroll: true });
    },
  };
}

/** Calls what belongs to a row once, when the row is about to be seen in its list. */
export function whenSeen(root: HTMLElement, rootMargin: string) {
  const waiting = new Map<Element, () => void>(),
    eye = new IntersectionObserver(
      list => {
        for (const { target, isIntersecting } of list) {
          if (!isIntersecting) continue;
          eye.unobserve(target);
          waiting.get(target)?.();
          waiting.delete(target);
        }
      },
      { root, rootMargin },
    );
  return {
    add(row: Element, fn: () => void) {
      waiting.set(row, fn);
      eye.observe(row);
    },
    clear() {
      waiting.clear();
      eye.disconnect();
    },
  };
}
/** Chooses all of these, or none of them when all are chosen already. */
export function flip<T>(picked: Set<T>, list: readonly T[]) {
  const on = list.every(o => picked.has(o));
  for (const o of list) {
    if (on) picked.delete(o);
    else picked.add(o);
  }
}
