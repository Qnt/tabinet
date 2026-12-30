// The collection as one file: saved to the person's computer and loaded back, there or on another computer.
import { type Entry, mend } from '../card/entry';
import type { Portrait } from '../engine/types';
import { pageKey } from './address';
import { type Collection, change, type Group, oneGroup, readAll, type SavedCard, TITLE_MAX, tidyNote } from './cards';

const KIND = 'site-cards'; // not the product's name: older files have to stay readable after a new one
const VERSION = 1;

/** What loading a file did. */
interface Restored {
  added: number;
  /** The file had a later version of a card. */
  updated: number;
  /** The collection already had the same or a later version. */
  kept: number;
  /** Damaged records, left out. */
  skipped: number;
}

export function pack(all: Collection, now = Date.now()): string {
  return JSON.stringify({ kind: KIND, version: VERSION, saved: new Date(now).toISOString(), ...all });
}

const isText = (v: unknown): v is string => typeof v === 'string';
const time = (v: unknown) => (Number.isFinite(v) ? (v as number) : 0);
const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

const pin = ({ pinned, pinnedAt }: Record<string, unknown>) =>
  typeof pinned === 'boolean' ? { pinned, pinnedAt: time(pinnedAt) } : {};

function group(v: unknown): Group | null {
  return isRecord(v) && isText(v.id) && isText(v.name)
    ? { id: v.id, name: v.name, made: time(v.made), ...pin(v) }
    : null;
}

function isPortrait(v: unknown): v is Portrait {
  return (
    isRecord(v) &&
    isText(v.host) &&
    isText(v.name) &&
    isText(v.bg) &&
    [v.vw, v.vh, v.full, v.round].every(Number.isFinite) &&
    [v.colors, v.blocks, v.strips].every(l => Array.isArray(l) && l.every(Array.isArray))
  );
}

/** A record of a file made fit for the collection. Anyone can edit a file, so nothing in it is taken on trust. */
function card(v: unknown, groups: Set<string>): SavedCard | null {
  if (!isRecord(v) || !isText(v.page) || !isPortrait(v.portrait)) return null;
  try {
    const page = pageKey(v.page),
      entry = mend(v as unknown as Entry, v.portrait);
    if (!page || !entry || !isText(entry.card.name) || !isRecord(entry.card.colors)) return null;
    if (!Object.values(entry.card.colors).every(c => /^#[0-9a-f]{6}$/i.test(c))) return null;
    const note = isText(v.note) ? tidyNote(v.note) : undefined,
      called = isText(v.called) ? tidyNote(v.called, TITLE_MAX) : undefined;
    return {
      ...entry,
      pins: entry.pins.filter(isText),
      page,
      site: v.portrait.host,
      title: isText(v.title) ? v.title : v.portrait.name,
      made: time(v.made),
      changed: time(v.changed),
      icon: isText(v.icon) && /^data:image\//.test(v.icon) ? v.icon : '',
      groups: Array.isArray(v.groups) ? oneGroup(v.groups.filter(isText), groups) : [],
      portrait: v.portrait,
      ...(called === undefined ? {} : { called, renamed: time(v.renamed) }),
      ...(note === undefined ? {} : { note, noted: time(v.noted) }),
      ...(v.early === true ? { early: true } : {}),
      ...pin(v),
    };
  } catch {
    return null;
  }
}

/** Reads a file. Throws when it is not a collection or comes from a newer version of the extension. */
export function unpack(text: string): Collection & { skipped: number } {
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    throw new Error('not a collection');
  }
  if (!isRecord(file) || file.kind !== KIND || !Array.isArray(file.cards)) throw new Error('not a collection');
  if (!(Number(file.version) <= VERSION)) throw new Error('newer version');
  const groups = (Array.isArray(file.groups) ? file.groups : []).map(group).filter(g => g !== null),
    ids = new Set(groups.map(g => g.id)),
    cards = file.cards.map(c => card(c, ids)).filter(c => c !== null);
  return { cards, groups, skipped: file.cards.length - cards.length };
}

/** Of what a person wrote on two versions of a card, or of its pin, the later one. Without its time it is older than any timed one; nothing at all is older still. */
function later(
  old: SavedCard | undefined,
  c: SavedCard,
  text: 'note' | 'called' | 'pinned',
  at: 'noted' | 'renamed' | 'pinnedAt',
) {
  const mark = (card: SavedCard) => (card[text] === undefined ? -Infinity : (card[at] ?? 0)),
    from = !old || mark(c) > mark(old) ? c : old;
  return {
    fields: from[text] === undefined ? {} : { [text]: from[text], [at]: from[at] },
    changed: !!old && from === c && (old[text] !== c[text] || old[at] !== c[at]),
  };
}

/** What has to be written so that the collection also holds everything from the file. Of two versions of a card the later one stays, but a made-up look never takes the place of a real one; the card stays in its group, and only one that is in none goes to that of the file. Of two notes, two titles given by the person and two pins, the one with the later time stays. `gone` are cards that were deleted: one that the file brings back is compared with them in the same way. */
export function merge(
  was: Collection,
  file: Collection,
  gone: readonly SavedCard[] = [],
): { write: Collection; done: Omit<Restored, 'skipped'> } {
  const cards = new Map(was.cards.map(c => [c.page, c])),
    known = new Set(was.groups.map(g => g.id)),
    all = new Set([...known, ...file.groups.map(g => g.id)]),
    deleted = new Map(gone.map(c => [c.page, c])),
    write = new Map<string, SavedCard>(),
    done = { added: 0, updated: 0, kept: 0 };
  for (const c of file.cards) {
    const here = cards.has(c.page),
      old = cards.get(c.page) ?? deleted.get(c.page);
    const note = later(old, c, 'note', 'noted'),
      title = later(old, c, 'called', 'renamed'),
      pinned = later(old, c, 'pinned', 'pinnedAt'),
      written = note.changed || title.changed || pinned.changed,
      better = !!old && (!old.early === !c.early ? c.changed > old.changed : !!old.early),
      next = !old || better ? c : old,
      own = oneGroup(old?.groups ?? [], all),
      groups = own.length ? own : oneGroup(c.groups, all),
      now = { ...next, groups, ...note.fields, ...title.fields, ...pinned.fields };
    if (!here) done.added++;
    else if (better || written) done.updated++;
    else done.kept++;
    if (!here || next !== old || groups.join() !== old.groups.join() || written) {
      cards.set(c.page, now);
      write.set(c.page, now);
    }
  }
  // A group of the file whose cards all stay elsewhere would come empty.
  const filled = new Set(file.cards.flatMap(c => c.groups)),
    used = new Set([...cards.values()].flatMap(c => c.groups)),
    groups = file.groups.filter(g => !known.has(g.id) && (used.has(g.id) || !filled.has(g.id)));
  return { write: { cards: [...write.values()], groups }, done };
}

export const saveBackup = async (now: number) => new Blob([pack(await readAll(), now)], { type: 'application/json' });

/** Adds the cards of a file to the collection; nothing that is there is lost. */
export async function loadBackup(file: Blob): Promise<Restored> {
  const { skipped, ...found } = unpack(await file.text());
  let done = { added: 0, updated: 0, kept: 0 };
  await change((was, gone) => {
    const m = merge(was, found, gone);
    done = m.done;
    return m.write;
  });
  return { ...done, skipped };
}
