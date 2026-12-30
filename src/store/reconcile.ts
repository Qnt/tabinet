import type { Collection, Group, SavedCard } from './cards';
import { CARD_LIMIT, FULL } from './limits';

// Ignore object insertion order and absent optional fields. Preserve signed zeros and array order.
export function same(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) || Array.isArray(b))
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => same(v, b[i]));
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)]))
    if (!same(Reflect.get(a, k), Reflect.get(b, k))) return false;
  return true;
}

export function portable(data: Collection): Collection {
  return { cards: data.cards.map(c => ({ ...c, icon: '' })), groups: data.groups };
}

export type Clock = Record<string, number>;
export function descends(current: Clock, prior: Clock) {
  return Object.entries(prior).every(([id, n]) => (current[id] ?? 0) >= n);
}

function combine<T>(local: T[], remote: T[], base: T[], key: (v: T) => string, merge: (a: T, b: T, old?: T) => T) {
  const left = new Map(local.map(v => [key(v), v])),
    right = new Map(remote.map(v => [key(v), v])),
    before = new Map(base.map(v => [key(v), v]));
  const out: T[] = [];
  for (const id of [...new Set([...left.keys(), ...right.keys()])].sort()) {
    const a = left.get(id),
      b = right.get(id),
      old = before.get(id);
    // Absence means deletion only relative to a shared snapshot. Keep concurrent edits.
    if (a === undefined || b === undefined) {
      const one = (a ?? b)!;
      if (!same(old, one)) out.push(one);
    } else if (same(a, b) || same(old, b)) out.push(a);
    else if (same(old, a)) out.push(b);
    else out.push(merge(a, b, old));
  }
  return out;
}
function pin(a: Group | SavedCard, b: Group | SavedCard) {
  const c = (a.pinnedAt ?? -1) > (b.pinnedAt ?? -1) ? a : b;
  return { pinned: c.pinned, pinnedAt: c.pinnedAt };
}
function card(a: SavedCard, b: SavedCard, old?: SavedCard) {
  const design = !!a.early !== !!b.early ? (a.early ? b : a) : a.changed > b.changed ? a : b;
  const note = (a.noted ?? -1) > (b.noted ?? -1) ? a : b;
  const title = (a.renamed ?? -1) > (b.renamed ?? -1) ? a : b;
  const groups = old && same(b.groups, old.groups) ? a.groups : b.groups;
  return {
    ...design,
    ...pin(a, b),
    note: note.note,
    noted: note.noted,
    called: title.called,
    renamed: title.renamed,
    groups,
  };
}
export function reconcile(
  local: Collection,
  remote: Collection,
  base: Collection = { cards: [], groups: [] },
): Collection {
  const groups = combine(
    local.groups,
    remote.groups,
    base.groups,
    g => g.id,
    (a, b, old) => ({ ...b, ...pin(a, b), name: b.name === old?.name ? a.name : b.name }),
  );
  const ids = new Set(groups.map(g => g.id));
  const cards = combine(local.cards, remote.cards, base.cards, c => c.page, card);
  if (cards.length > CARD_LIMIT) throw Error(FULL);
  return { groups, cards: cards.map(c => ({ ...c, groups: c.groups.filter(id => ids.has(id)).slice(-1) })) };
}
