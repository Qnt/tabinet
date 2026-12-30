// Bookmarks from Chrome become cards and packs: the invitation in an empty collection, the button behind "..." and the sheet with the folders.
import { make as el } from '../card/rows';
import type { Collection } from '../store/cards';
import { type Folder, planOf, withPages } from './bookmarks';
import { createBookmarks } from './browser';
import { count, type Hub, MOST, roomFor } from './hub';
import { drawIcon } from './icons';
import markup from './importer.html?raw';
import { createSheet, flip, whenSeen } from './sheet';
import { type Brought, type HubSource, NO_ROOM } from './source';

const packs = (n: number) => (n === 1 ? '1 pack' : `${n.toLocaleString('en-US')} packs`);
/** "71 cards and 9 packs added". */
export const said = ({ cards, packs: n }: Brought) =>
  cards || n ? `${[cards && count(cards), n && packs(n)].filter(Boolean).join(' and ')} added` : 'Cards added to packs';

export function createImporter(
  $: <T extends HTMLElement = HTMLElement>(id: string) => T,
  hub: Hub,
  source: HubSource,
  told: (done: Brought) => void,
) {
  document.body.insertAdjacentHTML('beforeend', markup);
  const bookmarks = createBookmarks(),
    sheet = createSheet(hub, $('importer'), close),
    yes = $<HTMLButtonElement>('importyes'),
    picked = new Set<Folder>(),
    rows = new Map<Folder, HTMLButtonElement>();
  let all: Folder[] = [], // those that hold pages
    was: Collection = { cards: [], groups: [] },
    busy = false;

  function row(f: Folder, deep: number): HTMLElement[] {
    const b = el('button', { type: 'button', onclick: () => toggle(withPages(f)) }),
      icons = el('span', { className: 'sites' }),
      li = el('li');
    b.setAttribute('role', 'checkbox');
    b.style.setProperty('--deep', String(Math.min(deep, 5)));
    b.append(
      el('span', { className: 'tick' }),
      el('span', { className: 'name', textContent: f.name }),
      icons,
      el('span', { className: 'many' }),
    );
    rows.set(f, b);
    seen.add(b, () => face(f, icons));
    li.append(b);
    return [li, ...f.inner.flatMap(i => row(i, deep + 1))];
  }
  /** The first icons of a folder. They are fetched when its row is about to be seen. */
  async function face(f: Folder, place: HTMLElement) {
    const list = await Promise.all(f.marks.slice(0, 6).map(m => bookmarks.icon(m.page)));
    for (const address of list.filter(Boolean).slice(0, 4))
      try {
        const { canvas, pale } = await drawIcon(address);
        canvas.className = pale ? 'pale' : '';
        place.append(canvas);
      } catch {
        // not a picture
      }
  }
  const seen = whenSeen($('folders'), '200px');

  function toggle(list: Folder[]) {
    if (busy) return;
    flip(picked, list);
    choice();
  }
  /** In the order of the list, so that a pack does not depend on what was pressed first. */
  const chosen = () => all.filter(f => picked.has(f));
  function choice() {
    for (const [f, b] of rows) {
      const list = withPages(f),
        on = list.filter(o => picked.has(o)).length;
      b.setAttribute('aria-checked', on === 0 ? 'false' : on === list.length ? 'true' : 'mixed');
    }
    const { fresh, joined, packs: made } = planOf(chosen(), was),
      room = Math.max(0, MOST - was.cards.length),
      over = fresh.length > room;
    $('every').textContent = all.length && all.every(f => picked.has(f)) ? 'Select none' : 'Select all';
    $('noroom').hidden = !over;
    $('noroom').textContent = room
      ? `${roomFor(room)}. Choose fewer folders.`
      : `Your collection is full at ${count(MOST)}. Delete some to import more.`;
    yes.disabled = busy || over || !(fresh.length || made.length || joined.size);
    yes.textContent = busy
      ? 'Importing…'
      : !picked.size
        ? 'Choose folders'
        : fresh.length
          ? `Import ${count(fresh.length)}`
          : made.length
            ? `Add ${packs(made.length)}`
            : joined.size
              ? 'Add to packs'
              : 'Nothing new to import';
  }
  $('every').onclick = () => toggle(all);

  async function begin(button: HTMLElement) {
    if (busy) return;
    // The question of Chrome needs the press itself, so nothing may be waited for before it.
    const asked = bookmarks.ask();
    hub.shut();
    busy = true;
    try {
      if (!(await asked)) return hub.tell('To import, allow access to your bookmarks');
      const [tree, now] = await Promise.all([bookmarks.folders(), source.read()]);
      if (!tree.length) return hub.tell('This browser has no bookmarks yet');
      was = now;
      all = tree.flatMap(withPages);
      const known = new Set(was.cards.map(c => c.page));
      picked.clear();
      rows.clear();
      seen.clear();
      $('folders').replaceChildren(...tree.flatMap(f => row(f, 0)));
      for (const [f, b] of rows) {
        const fresh = f.marks.filter(m => !known.has(m.page)).length,
          old = f.marks.length - fresh;
        (b.lastElementChild as HTMLElement).textContent = !f.marks.length
          ? ''
          : !old
            ? fresh.toLocaleString('en-US')
            : fresh
              ? `${fresh.toLocaleString('en-US')} new, ${old.toLocaleString('en-US')} in collection`
              : 'All in collection';
      }
      sheet.open(button, $('importno'));
      $('folders').scrollTop = 0;
    } catch (e) {
      console.error(e);
      hub.tell('Couldn’t read the bookmarks. Try again');
    } finally {
      busy = false;
      choice();
    }
  }
  function close() {
    if (!busy) sheet.shut();
  }
  $('importno').onclick = close;
  yes.onclick = async () => {
    if (busy || !source.bring) return;
    busy = true;
    choice();
    let done: Brought | null = null,
      full = false;
    try {
      done = await source.bring(chosen(), bookmarks.icon);
    } catch (e) {
      full = e instanceof Error && e.message === NO_ROOM;
      if (full) was = await source.read().catch(() => was);
      else console.error(e);
    }
    busy = false;
    if (!done) {
      choice();
      if (full) return; // the sheet says so itself
      return hub.tell('Couldn’t import, nothing was added. Try again');
    }
    sheet.shut($('cards'));
    hub.go('all');
    if (await hub.reread()) told(done);
  };

  // ---------- where it is found ----------
  const enter = el('button', { type: 'button', id: 'fromchrome', textContent: 'Import bookmarks' });
  enter.onclick = () => begin($('more'));
  $('files').prepend(enter);
  const more = $('more'),
    name = 'Import, save or load cards';
  more.title = name;
  more.setAttribute('aria-label', name);
  $('beginimport').onclick = () => begin($('beginimport'));
}
