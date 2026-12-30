// The hub's cards from the extension's own database.
import { remade, roll } from '../card/entry';
import { NAME } from '../name';
import { namesOf, titleIn } from '../page/names';
import { publicAddress } from '../store/address';
import {
  amend,
  change,
  dropExpired,
  eraseCards,
  LOOK,
  oneGroup,
  type Picture,
  putCard,
  putGroup,
  putPicture,
  readAll,
  readDeleted,
  readPicture,
  removeCards,
  removeGroup,
  restoreCards,
  type SavedCard,
  watch,
} from '../store/cards';
import { FULL } from '../store/limits';
import { bring, type Import, planOf, settle } from './bookmarks';
import { borrow, titled } from './borrow';
import { localIcons } from './browser';
import { count, MOST } from './hub';
import { drawIcon } from './icons';
import { SMALL } from './painter';
import { type HubCard, type HubSource, NO_ROOM } from './source';

// A note or a title written a moment before the page was closed: the database does not get to it any more, so it waits here for the next visit.
const DRAFTS = 'collection-notes';
type Draft = Pick<SavedCard, 'note' | 'noted' | 'called' | 'renamed'>;
function drafts(change?: (all: Record<string, Draft>) => void): Record<string, Draft> {
  try {
    const all = JSON.parse(localStorage.getItem(DRAFTS) ?? '{}');
    if (change) {
      change(all);
      if (Object.keys(all).length) localStorage.setItem(DRAFTS, JSON.stringify(all));
      else localStorage.removeItem(DRAFTS);
    }
    return all;
  } catch {
    return {}; // storage may be turned off
  }
}

/** The answers of `fn` in the order of the list, a few asked at a time. */
async function each<T, R>(list: readonly T[], atOnce: number, fn: (v: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  let next = 0;
  const work = async () => {
    while (next < list.length) {
      const i = next++;
      out[i] = await fn(list[i]);
    }
  };
  await Promise.all(Array.from({ length: atOnce }, work));
  return out;
}

/** Export on demand. A browser that blocks workers can still save the collection. */
async function exportFile(now: number) {
  let worker: Worker | undefined;
  try {
    worker = new Worker(new URL('./export-worker.ts', import.meta.url), { type: 'module' });
    const task = worker;
    const file = await new Promise<Blob | null>(resolve => {
      task.onmessage = e => resolve(e.data);
      task.onerror = task.onmessageerror = () => resolve(null);
      task.postMessage(now);
    });
    if (file instanceof Blob) return file;
  } catch {
    // Fall through to the same read in the collection tab.
  } finally {
    worker?.terminate();
  }
  const { saveBackup } = await import('../store/backup');
  return saveBackup(now);
}

export async function createKept(): Promise<HubSource> {
  const localIcon = localIcons();
  let canReadIcons: Promise<boolean> | undefined;
  const pending = new Map<string, Promise<Picture | undefined>>(),
    missing = new WeakSet<HubCard>(),
    pale = new Map<string, boolean>();
  const key = (c: HubCard) => c.page + ' ' + c.changed + ' ' + LOOK;
  // Share a read between sharp and small requests. Keep no blobs after decoding.
  function lookup(c: HubCard) {
    const k = key(c),
      existing = pending.get(k);
    if (existing) return existing;
    const changed = c.changed;
    const read = readPicture(c.page)
      .then(p => (p?.changed === changed && p.look === LOOK ? p : undefined))
      .finally(() => {
        if (pending.get(k) === read) pending.delete(k);
      });
    pending.set(k, read);
    return read;
  }
  // One after another, in the order in which the person did it.
  let last: Promise<unknown> = Promise.resolve();
  const then = <T>(fn: () => Promise<T>): Promise<T> => {
    const p = last.then(fn);
    last = p.catch(() => {});
    return p;
  };
  async function write(page: string, { note, noted, called, renamed }: Draft) {
    await putCard(
      page,
      was =>
        was && {
          ...was,
          ...((was.noted ?? 0) < (noted ?? 0) && { note, noted }),
          ...((was.renamed ?? 0) < (renamed ?? 0) && { called, renamed }),
        },
    );
    drafts(all => {
      if (all[page]?.noted === noted && all[page]?.renamed === renamed) delete all[page];
    });
  }
  /** Stores what the person wrote about a card; until that is done it waits among the drafts. */
  function jot(page: string, words: Draft) {
    const draft = drafts(all => {
      all[page] = { ...all[page], ...words };
    })[page];
    return then(() => write(page, draft ?? words));
  }
  const dressed = (c: SavedCard): HubCard => ({
    ...c,
    home: c.site.replace(/^www\./, ''),
    topic: '',
    get pale() {
      return pale.get(this.icon);
    },
  });
  const options: ImageBitmapOptions = { premultiplyAlpha: 'premultiply' };
  const resize = { ...options, resizeWidth: SMALL[0], resizeHeight: SMALL[1], resizeQuality: 'medium' as const };
  async function encode(page: string, changed: number, canvas: HTMLCanvasElement): Promise<Picture | undefined> {
    const image = await new Promise<Blob | null>(done => canvas.toBlob(done, 'image/webp', 0.92));
    if (!image) return;
    // Derive the lossless thumbnail from the same decoded WebP as older collections.
    const small = document.createElement('canvas');
    [small.width, small.height] = SMALL;
    const bitmap = await createImageBitmap(image, resize);
    try {
      small.getContext('2d')?.drawImage(bitmap, 0, 0);
    } finally {
      bitmap.close();
    }
    const thumbnail = await new Promise<Blob | null>(done => small.toBlob(done));
    return { page, changed, look: LOOK, image, thumbnail: thumbnail ?? undefined };
  }
  // Also for a person who never looks at the deleted cards: their time ends.
  setTimeout(() => then(() => dropExpired()).catch(() => {}), 5000);
  return {
    topics: false,
    async read() {
      await last;
      for (const [page, draft] of Object.entries(drafts())) await write(page, draft).catch(() => {});
      const { cards, groups } = await readAll();
      // Before 2026-12-30 a card could be in several packs.
      const there = new Set(groups.map(g => g.id)),
        many = cards.filter(c => c.groups.length > 1);
      for (const c of many) c.groups = oneGroup(c.groups, there);
      if (many.length) await then(() => amend(new Map(many.map(c => [c.page, { groups: c.groups }]))));
      cards.sort((a, b) => b.made - a.made);
      groups.sort((a, b) => b.made - a.made);
      return { cards: cards.map(dressed), groups };
    },
    watch,
    ready: c => !missing.has(c),
    picture: key,
    async small(c) {
      const k = key(c),
        p = await lookup(c).catch(() => undefined);
      if (!p) {
        if (k === key(c)) missing.add(c);
        return null;
      }
      if (p.thumbnail)
        try {
          return await createImageBitmap(p.thumbnail, options);
        } catch {
          /* Fall back to the original. */
        }
      try {
        return await createImageBitmap(p.image, resize);
      } catch {
        missing.add(c);
        return null;
      }
    },
    async sharp(c) {
      const p = await lookup(c);
      return p ? createImageBitmap(p.image, options) : null;
    },
    async icon(c) {
      if (!c.icon) {
        canReadIcons ??= chrome.permissions.contains({ permissions: ['favicon'] }).catch(() => false);
        if (!(await canReadIcons)) return null;
        c.icon = await localIcon(c.page);
        if (!c.icon) return null;
      }
      const drawn = await drawIcon(c.icon);
      pale.set(c.icon, drawn.pale);
      return drawn.canvas;
    },
    redrawn(c, canvas) {
      const k = key(c),
        image = encode(c.page, c.changed, canvas);
      missing.delete(c);
      pending.set(k, image);
      return then(async () => {
        const p = await image;
        if (p) await putPicture(p);
      }).finally(() => {
        if (pending.get(k) === image) pending.delete(k);
      });
    },
    save(c, entry, portrait) {
      const { page, changed } = c;
      c.early = undefined;
      const now = structuredClone({ card: entry.card, pins: entry.pins, v: entry.v, portrait });
      return then(() => putCard(page, was => was && { ...was, ...now, changed, early: undefined }));
    },
    remove(cards) {
      const pages = cards.map(c => c.page);
      return then(() => removeCards(pages));
    },
    deleted: () => then(async () => (await readDeleted()).map(c => ({ ...dressed(c), deleted: c.deleted }))),
    restore: pages => then(() => restoreCards(pages, MOST)),
    erase: pages => then(() => eraseCards(pages)),
    putGroup(g) {
      const now = { ...g };
      return then(() => putGroup(now));
    },
    removeGroup(g) {
      return then(() => removeGroup(g.id));
    },
    regroup(cards) {
      const now = new Map(cards.map(c => [c.page, { groups: [...c.groups] }]));
      return then(() => amend(now));
    },
    pin(cards) {
      const now = new Map(cards.map(({ page, pinned, pinnedAt }) => [page, { pinned, pinnedAt }]));
      return then(() => amend(now));
    },
    note: ({ page, note, noted }) => jot(page, { note, noted }),
    rename: ({ page, called, renamed }) => jot(page, { called, renamed }),
    async bring(chosen, icon) {
      canReadIcons = undefined;
      await last;
      const all = await readAll(),
        plan = planOf(chosen, all),
        // A card made from its page knows how its site is laid out and what it is called.
        kin = new Map(all.cards.filter(c => !c.early).map(c => [c.site.replace(/^www\./, ''), c])),
        icons = await each(plan.fresh, 12, ({ mark }) => icon(mark.page)),
        now = Date.now(),
        made: SavedCard[] = [];
      let pause = performance.now() + 12;
      for (const [i, { mark }] of plan.fresh.entries()) {
        if (performance.now() > pause) {
          await new Promise(done => setTimeout(done));
          pause = performance.now() + 12;
        }
        const u = new URL(publicAddress(mark.href)),
          names = namesOf(mark.title, u),
          near = kin.get(names.host),
          portrait = borrow(u, near?.portrait);
        portrait.name = near?.portrait.name ?? names.name;
        portrait.title = names.title || (mark.title ? '' : portrait.title);
        made.push({
          card: roll(portrait, 0),
          pins: [],
          v: 2,
          page: mark.page,
          site: portrait.host,
          title: mark.title ? titleIn(mark.title, names) : portrait.title || portrait.name,
          made: now - i, // the order of the bookmarks
          changed: now - i,
          icon: icons[i] || near?.icon || '',
          groups: [],
          portrait,
          early: true,
        });
      }
      let done: Import = { made: [], joined: new Map(), packs: [] };
      await then(() =>
        change((was, gone) => {
          done = settle(was, chosen, made, gone);
          if (done.made.length && was.cards.length + done.made.length > MOST) throw new Error(NO_ROOM);
          return bring(was, done);
        }),
      );
      return {
        cards: done.made.length,
        packs: done.packs.length,
      };
    },
    remake(c, site, icon) {
      return then(async () => {
        let now: SavedCard | undefined;
        await putCard(c.page, was => {
          if (!was?.early) return;
          now = {
            ...was,
            card: remade(was.card, site),
            // The page may have led elsewhere; the card belongs to the address that was saved.
            portrait: { ...site, host: was.portrait.host, path: was.portrait.path, url: was.portrait.url },
            title: titled(was, site),
            icon: was.icon || icon,
            changed: Date.now(),
            early: undefined,
          };
          return now;
        });
        if (!now) return false;
        // Not the packs and the note: the person may have changed them meanwhile.
        const { card, portrait, title, changed } = now;
        Object.assign(c, { card, portrait, title, icon: now.icon, changed, early: undefined });
        return true;
      });
    },

    async backup() {
      const now = Date.now();
      await last;
      const url = URL.createObjectURL(await exportFile(now)),
        a = document.createElement('a'),
        day = new Date(now).toLocaleDateString('sv'); // 2026-12-25
      a.href = url;
      a.download = `${NAME.toLowerCase()}-${day}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      return { text: 'Collection saved to a file', fine: true };
    },
    async load(file) {
      try {
        const { loadBackup } = await import('../store/backup'),
          r = await then(() => loadBackup(file)),
          said = [
            r.added && `${count(r.added)} added`,
            r.updated && `${count(r.updated)} updated`,
            r.skipped && `${count(r.skipped)} unreadable`,
          ].filter(Boolean);
        if (!said.length) return { text: 'Everything in this file is already in your collection' };
        return { text: `From the file: ${said.join(', ')}`, fine: !r.skipped };
      } catch (e) {
        const why = e instanceof Error ? e.message : '';
        if (why === FULL) return { text: FULL + ' No cards were imported.' };
        if (why === 'not a collection') return { text: 'This isn’t a collection file' };
        if (why === 'newer version')
          return { text: 'This file comes from a newer version of the extension. Update the extension and try again' };
        throw e;
      }
    },
  };
}
