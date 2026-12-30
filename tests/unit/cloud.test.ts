import { expect, test } from 'bun:test';
import { cards } from '../../playground/compact/fixtures';
import type { SavedCard } from '../../src/store/cards';
import { FULL } from '../../src/store/limits';
import { descends, portable, reconcile } from '../../src/store/reconcile';

const card = {
  ...cards[0],
  groups: [],
  icon: '',
  note: 'before',
  noted: 1,
  called: undefined,
  renamed: undefined,
  pinned: undefined,
  pinnedAt: undefined,
};
const collection = (...cards: SavedCard[]) => ({ cards, groups: [] });
const base = collection(card),
  empty = collection();
test('first sync merges pages and keeps icons local', () => {
  const local = portable(collection({ ...card, icon: 'local' }));
  const result = reconcile(local, collection(cards[1], card));
  expect(result.cards).toHaveLength(2);
  expect(result.cards.find(c => c.page === card.page)?.icon).toBe('');
});
test('shared deletions win over unchanged copies but keep concurrent edits', () => {
  expect(reconcile(base, empty, base)).toEqual(empty);
  expect(reconcile(empty, base, base)).toEqual(empty);
  const edited = collection({ ...card, note: 'new', noted: 2 });
  expect(reconcile(empty, edited, base)).toEqual(edited);
  expect(reconcile(edited, empty, base)).toEqual(edited);
});
test('a remote rename survives a concurrent local note and pin', () => {
  const local = collection({ ...card, note: 'after', noted: 2, pinned: true, pinnedAt: 3 });
  const remote = collection({ ...card, called: 'New title', renamed: 4 });
  expect(reconcile(local, remote, base).cards[0]).toMatchObject({ note: 'after', pinned: true, called: 'New title' });
});
test('the combined collection cannot exceed 450 even across profiles', () => {
  expect(() => reconcile(collection(...cards.slice(0, 450)), collection(cards[450]))).toThrow(FULL);
});
test('a different device branch is not proof of deletion', () => {
  expect(descends({ a: 1, b: 2 }, { a: 1 })).toBe(true);
  expect(descends({ b: 3 }, { a: 1, b: 2 })).toBe(false);
});
