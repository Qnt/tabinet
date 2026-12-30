// The collection: one card per page. Lives in the extension's own database, so only its own pages and the background may open it;
// a script inside a site would get the site's database instead.

import type { Entry } from '../card/entry';
import type { Portrait } from '../engine/types';
import { CARD_LIMIT, FULL } from './limits';
import { same } from './reconcile';

export interface SavedCard extends Entry {
  /** Address of the page without advertising tags and the place on it; see `pageKey`. */
  page: string;
  /** Groups the pages of one site. */
  site: string;
  /** What the page itself is called, or its bookmark. */
  title: string;
  /** The title that a person gave the card in place of that one; empty when they took it back. See `titleFor`. */
  called?: string;
  /** When `called` was last changed, milliseconds. */
  renamed?: number;
  /** When the card was made and last changed, milliseconds. */
  made: number;
  changed: number;
  /** The site's small icon as a data address; empty when it could not be read. */
  icon: string;
  /** The id of the person's own group in which the card is, or nothing: a card is in one at most. Older collections and files may hold several, see `oneGroup`. */
  groups: string[];
  /** What the card is drawn from. */
  portrait: Portrait;
  /** The person's own note about the page: one line, trimmed, at most `NOTE_MAX` characters. */
  note?: string;
  /** When `note` was last changed, milliseconds. */
  noted?: number;
  /** The look was made up from the address and nobody has changed it since, so the card can still be made from its page. */
  early?: boolean;
  /** Stands at the start of the collection. Not `pins`, those are the locks of the design. */
  pinned?: boolean;
  /** When `pinned` was last changed, milliseconds. What was pinned earlier stands first. */
  pinnedAt?: number;
}

/** The longest a note may be, in characters. */
export const NOTE_MAX = 200;
/** The longest a title that a person gives may be, in characters. */
export const TITLE_MAX = 200;
/** A note or a title as it is kept: one line, trimmed, at most `max` characters. */
export const tidyNote = (text: string, max = NOTE_MAX) =>
  text
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
    .replace(/[\uD800-\uDBFF]$/, '') // half of a sign that was cut in two
    .trimEnd();

/** What the card is called in the collection. */
export const titleFor = (c: Pick<SavedCard, 'title' | 'called'>) => c.called || c.title;

/** A change is later than the stored one in any case: that may come from a computer whose clock is ahead, and the later one wins. */
const after = (was = 0) => Math.max(Date.now(), was + 1);
/** What a person wrote as the note of a card; null if that is what it has already. */
export function noteOf(was: Pick<SavedCard, 'note' | 'noted'>, text: string) {
  const note = tidyNote(text);
  return note === (was.note ?? '') ? null : { note, noted: after(was.noted) };
}
/** What a person called a card; null if it is called so already. Without words, or with those of the page, it is the page's own title again. */
export function callOf(was: Pick<SavedCard, 'title' | 'called' | 'renamed'>, text: string) {
  if (text.trim() === titleFor(was).trim()) return null; // also one longer than may be written here
  const given = tidyNote(text, TITLE_MAX),
    called = given === was.title.trim() ? '' : given;
  return called === (was.called ?? '') ? null : { called, renamed: after(was.renamed) };
}

/** Pins a card or a group, or takes the pin out. */
export const pinOf = (was: Pick<SavedCard, 'pinnedAt'>, pinned: boolean) => ({ pinned, pinnedAt: after(was.pinnedAt) });
/** The pinned ones, the earliest first: a new pin never moves the others. */
export const pinnedOf = <T>(list: readonly T[], of: (v: T) => Pick<SavedCard, 'pinned' | 'pinnedAt'>) =>
  list.filter(v => of(v).pinned).sort((a, b) => (of(a).pinnedAt ?? 0) - (of(b).pinnedAt ?? 0));

/** Of the groups of a card the one it stays in: of those that are there the last, it was put into that one latest. */
export const oneGroup = (ids: readonly string[], there: { has(id: string): boolean }) =>
  ids.filter(id => there.has(id)).slice(-1);

/** A group that a person made and named. */
export interface Group extends Pick<SavedCard, 'pinned' | 'pinnedAt'> {
  id: string;
  name: string;
  made: number;
}

/** A deleted card waits here before it is gone for good. A page is either in the collection or here, never in both. */
export interface DeletedCard extends SavedCard {
  /** When it was deleted, milliseconds. */
  deleted: number;
}
/** Days that a deleted card can be brought back. */
export const DAYS_KEPT = 30;
/** A day in milliseconds. */
const DAY = 864e5;
/** Whole days until a deleted card is gone; the clock may have been wrong when it was deleted. */
export const daysLeft = (deleted: number, now = Date.now()) =>
  Math.min(DAYS_KEPT, Math.max(0, Math.ceil((deleted - now) / DAY + DAYS_KEPT)));

/** Raise it when the engine draws the same card in another way: the hub then draws its pictures again. 2: the words on the cards are in English. 3: real depth. */
export const LOOK = 3;

/** A card drawn once, so that the hub can show hundreds at a time. Can always be made again, so a backup leaves it out. */
export interface Picture {
  page: string;
  /** `changed` of the card it was made from; another number there means it is out of date. */
  changed: number;
  /** `LOOK` of the time when it was drawn; pictures made before there was one have none. */
  look?: number;
  image: Blob;
  thumbnail?: Blob;
}

const DATABASE = 'collection', // a new name here would lose everyone's cards
  STORE = 'cards',
  GROUPS = 'groups',
  PICTURES = 'pictures',
  DELETED = 'deleted';
let db: Promise<IDBDatabase> | null = null;

const result = <T>(q: IDBRequest<T>) =>
  new Promise<T>((done, fail) => {
    q.onsuccess = () => done(q.result);
    q.onerror = () => fail(q.error);
  });

const finished = (t: IDBTransaction) =>
  new Promise<void>((done, fail) => {
    t.oncomplete = () => done();
    t.onabort = t.onerror = () => fail(t.error);
  });

function open(): Promise<IDBDatabase> {
  if (!db) {
    const q = indexedDB.open(DATABASE, 2);
    q.onupgradeneeded = e => {
      // Holds `DeletedCard`. Its picture stays where it was.
      q.result.createObjectStore(DELETED, { keyPath: 'page' }).createIndex(DELETED, DELETED);
      if (e.oldVersion) return;
      const s = q.result.createObjectStore(STORE, { keyPath: 'page' });
      // Existing version-one databases may also have unused site and made indexes.
      s.createIndex(GROUPS, GROUPS, { multiEntry: true });
      q.result.createObjectStore(GROUPS, { keyPath: 'id' }); // holds `Group`
      q.result.createObjectStore(PICTURES, { keyPath: 'page' }); // holds `Picture`
    };
    db = result(q).then(d => {
      // Another version of the extension wants to change the database.
      d.onversionchange = () => {
        d.close();
        db = null;
      };
      return d;
    });
    db.catch(() => {
      db = null;
    });
  }
  return db;
}

export async function getCard(page: string): Promise<SavedCard | undefined> {
  return result((await open()).transaction(STORE).objectStore(STORE).get(page));
}

/** Every card is written with this: one that was deleted and is there again is not among the deleted any more. */
function keep(t: IDBTransaction, card: SavedCard) {
  t.objectStore(STORE).put(card);
  t.objectStore(DELETED).delete(card.page);
}

/** Reads the card of a page and writes what `fn` makes of it, in one step, so two changes can't overwrite each other. */
export async function putCard(page: string, fn: (was: SavedCard | undefined) => SavedCard | undefined): Promise<void> {
  const t = (await open()).transaction([STORE, DELETED], 'readwrite'),
    s = t.objectStore(STORE);
  const done = finished(t);
  const was = await result<SavedCard | undefined>(s.get(page));
  const now = fn(was);
  if (now && !was && (await result(s.count())) >= CARD_LIMIT) throw Error(FULL);
  if (now) keep(t, now);
  await done;
  if (now) tell();
}

export interface Collection {
  cards: SavedCard[];
  groups: Group[];
}

export async function readAll(): Promise<Collection> {
  const t = (await open()).transaction([STORE, GROUPS]);
  const [cards, groups] = await Promise.all([
    result<SavedCard[]>(t.objectStore(STORE).getAll()),
    result<Group[]>(t.objectStore(GROUPS).getAll()),
  ]);
  return { cards, groups };
}

/** Only a backup merge and an import need to inspect the whole collection. `fn` answers with what has to be written. It also gets the cards that can still be brought back: what it writes takes them from the deleted ones, so nothing of theirs may be lost. Packs that are not there any more are left out here. */
export async function change(fn: (was: Collection, gone: SavedCard[]) => Collection) {
  const t = (await open()).transaction([STORE, GROUPS, DELETED], 'readwrite'),
    done = finished(t),
    cards = t.objectStore(STORE),
    groups = t.objectStore(GROUPS);
  const [c, g, d] = await Promise.all([
    result<SavedCard[]>(cards.getAll()),
    result<Group[]>(groups.getAll()),
    result<DeletedCard[]>(t.objectStore(DELETED).getAll()),
  ]);
  const gone = d.filter(c => daysLeft(c.deleted)).map(({ deleted: _, ...card }) => card),
    next = fn({ cards: c, groups: g }, gone);
  const pages = new Set(c.map(card => card.page));
  for (const card of next.cards) pages.add(card.page);
  if (pages.size > Math.max(CARD_LIMIT, c.length)) throw Error(FULL);
  const ids = new Set([...g, ...next.groups].map(o => o.id));
  for (const card of next.cards) keep(t, { ...card, groups: oneGroup(card.groups, ids) });
  for (const group of next.groups) groups.put(group);
  await done;
  tell();
}

async function write(stores: string[], apply: (t: IDBTransaction) => void) {
  const t = (await open()).transaction(stores, 'readwrite'),
    done = finished(t);
  try {
    apply(t);
  } catch (error) {
    t.abort();
    await done.catch(() => {});
    throw error;
  }
  await done;
  tell();
}
/** The cards go to the deleted ones, with their pictures. */
export const removeCards = (pages: string[], now = Date.now()) =>
  write([STORE, DELETED], t => {
    const cards = t.objectStore(STORE);
    for (const page of pages) {
      const q = cards.get(page);
      q.onsuccess = () => {
        if (!q.result) return;
        t.objectStore(DELETED).put({ ...q.result, deleted: now } satisfies DeletedCard);
        cards.delete(page);
      };
    }
  });
export const putGroup = (group: Group) => write([GROUPS], t => t.objectStore(GROUPS).put(group));

export const removeGroup = (id: string) =>
  write([STORE, GROUPS], t => {
    t.objectStore(GROUPS).delete(id);
    const cards = t.objectStore(STORE),
      members = cards.index(GROUPS).getAll(id);
    members.onsuccess = () => {
      for (const card of members.result as SavedCard[])
        cards.put({ ...card, groups: card.groups.filter(g => g !== id) });
    };
  });

/** Writes these fields of the cards that are still there. */
export const amend = (changes: Map<string, Partial<Pick<SavedCard, 'groups' | 'pinned' | 'pinnedAt'>>>) =>
  write([STORE], t => {
    const cards = t.objectStore(STORE);
    for (const [page, now] of changes) {
      const q = cards.get(page);
      q.onsuccess = () => {
        if (q.result) cards.put({ ...q.result, ...now });
      };
    }
  });

// ---------- deleted cards ----------
async function expire(t: IDBTransaction, now: number) {
  const s = t.objectStore(DELETED);
  for (const page of await result(s.index(DELETED).getAllKeys(IDBKeyRange.upperBound(now - DAYS_KEPT * DAY)))) {
    s.delete(page);
    t.objectStore(PICTURES).delete(page);
  }
}
/** Those whose time is over are gone for good. */
export async function dropExpired(now = Date.now()): Promise<void> {
  const t = (await open()).transaction([DELETED, PICTURES], 'readwrite'),
    done = finished(t);
  await expire(t, now);
  return done;
}
/** The latest first, without those whose time is over. */
export async function readDeleted(now = Date.now()): Promise<DeletedCard[]> {
  const t = (await open()).transaction([DELETED, PICTURES], 'readwrite'),
    done = finished(t);
  await expire(t, now);
  const list = await result<DeletedCard[]>(t.objectStore(DELETED).getAll());
  await done;
  return list.sort((a, b) => b.deleted - a.deleted || b.made - a.made);
}
/** Back into the collection and into those of their packs that are still there. Gives the pages it was done to, or how many cards there is room for when that is too few. */
export async function restoreCards(pages: string[], most: number): Promise<string[] | number> {
  const t = (await open()).transaction([STORE, GROUPS, DELETED], 'readwrite'),
    done = finished(t),
    [found, groups, all] = await Promise.all([
      Promise.all(pages.map(p => result<DeletedCard | undefined>(t.objectStore(DELETED).get(p)))),
      result(t.objectStore(GROUPS).getAllKeys()),
      result(t.objectStore(STORE).count()),
    ]),
    list = found.filter(c => c !== undefined),
    known = new Set(groups as string[]),
    room = Math.max(0, Math.min(most, CARD_LIMIT) - all);
  const fits = list.length <= room;
  if (fits) for (const { deleted: _, ...card } of list) keep(t, { ...card, groups: oneGroup(card.groups, known) });
  await done;
  if (!fits) return room;
  if (list.length) tell();
  return list.map(c => c.page);
}
/** For good. */
export async function eraseCards(pages: string[]): Promise<void> {
  const t = (await open()).transaction([DELETED, PICTURES], 'readwrite'),
    done = finished(t);
  for (const page of pages) {
    const q = t.objectStore(DELETED).getKey(page);
    q.onsuccess = () => {
      if (q.result === undefined) return; // it is in the collection again, with its picture
      t.objectStore(DELETED).delete(page);
      t.objectStore(PICTURES).delete(page);
    };
  }
  return done;
}

// ---------- ready pictures ----------
export async function readPicture(page: string): Promise<Picture | undefined> {
  return result((await open()).transaction(PICTURES).objectStore(PICTURES).get(page));
}

export async function putPicture(picture: Picture): Promise<void> {
  const t = (await open()).transaction([STORE, PICTURES], 'readwrite'),
    done = finished(t);
  // Encoding may finish after an edit or deletion in another tab.
  const q = t.objectStore(STORE).get(picture.page);
  q.onsuccess = () => {
    if (q.result?.changed === picture.changed) t.objectStore(PICTURES).put(picture);
  };
  return done;
}

// ---------- other open pages of the extension ----------
let channel: BroadcastChannel | null = null;
const line = () => {
  channel ??= new BroadcastChannel(DATABASE);
  return channel;
};
// A service worker cannot wake itself with a runtime message.
let notify: (() => void) | undefined;
export function onLocalWrite(fn: () => void) {
  notify = fn;
}
function tell() {
  line().postMessage('changed');
  if (notify) notify();
  else if (typeof chrome !== 'undefined' && chrome.runtime?.id)
    chrome.runtime.sendMessage({ kind: 'collection-changed' }).catch(() => {});
}

/** `fn` hears that the collection was changed somewhere else: by a card made on a site or in another window. Returns the way to stop. */
export function watch(fn: () => void): () => void {
  const c = line();
  c.addEventListener('message', fn);
  return () => c.removeEventListener('message', fn);
}

// Compare and apply in one transaction. If a local edit landed during compression,
// the caller must read again. Remote removals use the ordinary 30-day trash.
export async function applyCloud(expected: Collection, next: Collection) {
  if (next.cards.length > CARD_LIMIT) throw Error(FULL);
  const t = (await open()).transaction([STORE, GROUPS, DELETED], 'readwrite'),
    done = finished(t);
  const cards = t.objectStore(STORE),
    groups = t.objectStore(GROUPS);
  const [here, packs] = await Promise.all([result<SavedCard[]>(cards.getAll()), result<Group[]>(groups.getAll())]);
  if (!same({ cards: here, groups: packs }, expected)) {
    await done;
    return false;
  }
  const byPage = new Map(here.map(c => [c.page, c]));
  const ids = new Set(next.groups.map(g => g.id));
  for (const g of packs) if (!ids.has(g.id)) groups.delete(g.id);
  for (const g of next.groups) groups.put(g);
  for (const c of next.cards) {
    const prior = byPage.get(c.page);
    const local = { ...c, icon: prior?.icon ?? '' };
    if (!same(prior, local)) keep(t, local);
    byPage.delete(c.page);
  }
  for (const old of byPage.values()) {
    t.objectStore(DELETED).put({ ...old, deleted: Date.now() });
    cards.delete(old.page);
  }
  await done;
  line().postMessage('changed');
  return true;
}
