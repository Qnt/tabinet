import { expect, test } from 'bun:test';
import samples from '../../playground/samples.json';
import { roll } from '../../src/card/entry';
import type { Portrait } from '../../src/engine/types';
import { merge, pack, unpack } from '../../src/store/backup';
import type { Collection, SavedCard } from '../../src/store/cards';

const SITES = samples as unknown as Portrait[];
const saved = (i: number, more: Partial<SavedCard> = {}): SavedCard => ({
  card: roll(SITES[i], i),
  pins: [],
  v: 2,
  page: `https://${SITES[i].host}/`,
  site: SITES[i].host,
  title: SITES[i].name,
  made: 100,
  changed: 200,
  icon: 'data:image/png;base64,AA==',
  groups: [],
  portrait: SITES[i],
  ...more,
});
const group = { id: 'g1', name: 'Путешествия', made: 5 };
const all: Collection = { cards: SITES.map((_, i) => saved(i, { groups: i % 2 ? ['g1'] : [] })), groups: [group] };

test('a collection comes back from a file as it was', () => {
  expect(unpack(pack(all))).toEqual({ ...all, skipped: 0 });
});

test('a foreign, broken or newer file is refused', () => {
  for (const bad of ['', 'x', '[]', '{}', '{"kind":"site-cards"}'])
    expect(() => unpack(bad)).toThrow('not a collection');
  expect(() => unpack(pack(all).replace('"version":1', '"version":2'))).toThrow('newer version');
});

test('damaged records are left out and counted, the rest is loaded', () => {
  const bad = [
    null,
    { page: 'https://a.b/' },
    { ...saved(0), page: 'javascript:alert(1)' },
    { ...saved(0), portrait: { ...SITES[0], blocks: 'x' } },
    { ...saved(0), card: { ...saved(0).card, colors: { a: 'url(x)' } } },
  ];
  const file = unpack(pack({ cards: [...bad, saved(1)] as SavedCard[], groups: [] }));
  expect(file.skipped).toBe(bad.length);
  expect(file.cards).toEqual([saved(1)]);
});

test('an icon from the network and unknown groups are dropped', () => {
  const [c] = unpack(pack({ cards: [saved(1, { icon: 'https://a.b/i.png', groups: ['nobody'] })], groups: [] })).cards;
  expect(c.icon).toBe('');
  expect(c.groups).toEqual([]);
});

test('a note comes back cleaned, and damaged notes are left out', () => {
  const noted = { ...all, cards: [saved(0, { note: 'Почему я сохранил', noted: 123 })] };
  expect(unpack(pack(noted))).toEqual({ ...noted, skipped: 0 });
  const text = JSON.parse(pack({ cards: [saved(1)], groups: [] }));
  text.cards[0].note = `  first\n\tsecond ${'x'.repeat(210)}`;
  text.cards[0].noted = Infinity;
  const [c] = unpack(JSON.stringify(text)).cards;
  expect(c.note).toBe('first second ' + 'x'.repeat(200 - 'first second '.length));
  expect(c.note?.length).toBe(200);
  expect(c.note?.includes('\n')).toBe(false);
  expect(c.noted).toBe(0);
  const [bad] = unpack(
    JSON.stringify({
      ...JSON.parse(pack({ cards: [saved(0)], groups: [] })),
      cards: [{ ...saved(0), note: 7, noted: 90 }],
    }),
  ).cards;
  expect('note' in bad).toBe(false);
  expect('noted' in bad).toBe(false);
});

test('a later note wins whatever card version wins, and an emptied one still wins', () => {
  const was: Collection = { cards: [saved(0, { title: 'here', changed: 300, note: 'mine', noted: 100 })], groups: [] };
  const file: Collection = {
    cards: [saved(0, { title: 'file', changed: 200, note: 'theirs', noted: 200 })],
    groups: [],
  };
  const first = merge(was, file);
  expect(first.done).toEqual({ added: 0, updated: 1, kept: 0 });
  expect(first.write.cards).toEqual([saved(0, { title: 'here', changed: 300, note: 'theirs', noted: 200 })]);

  const other = merge(
    { cards: [saved(1, { title: 'here', changed: 200, note: 'mine', noted: 300 })], groups: [] },
    { cards: [saved(1, { title: 'file', changed: 300, note: 'theirs', noted: 100 })], groups: [] },
  );
  expect(other.write.cards).toEqual([saved(1, { title: 'file', changed: 300, note: 'mine', noted: 300 })]);

  const emptied = merge(
    { cards: [saved(2, { note: 'old text', noted: 100 })], groups: [] },
    { cards: [saved(2, { note: '', noted: 200 })], groups: [] },
  );
  expect(emptied.done).toEqual({ added: 0, updated: 1, kept: 0 });
  expect(emptied.write.cards).toEqual([saved(2, { note: '', noted: 200 })]);
  const older = merge(
    { cards: [saved(2, { note: '', noted: 200 })], groups: [] },
    { cards: [saved(2, { note: 'old text', noted: 100 })], groups: [] },
  );
  expect(older.done).toEqual({ added: 0, updated: 0, kept: 1 });
  expect(older.write.cards).toEqual([]);

  const kept = merge(
    { cards: [saved(0, { title: 'here', changed: 200, note: 'mine', noted: 300 })], groups: [] },
    { cards: [saved(0, { title: 'file', changed: 300 })], groups: [] },
  );
  expect(kept.write.cards).toEqual([saved(0, { title: 'file', changed: 300, note: 'mine', noted: 300 })]);
});

test('a merge that only brings a newer note writes the card', () => {
  const base = saved(3, { title: 'same', changed: 200 });
  const was: Collection = { cards: [{ ...base, note: 'old', noted: 100 }], groups: [] };
  const file: Collection = { cards: [{ ...base, note: 'new', noted: 200 }], groups: [] };
  const m = merge(was, file);
  expect(m.done).toEqual({ added: 0, updated: 1, kept: 0 });
  expect(m.write.cards).toEqual([{ ...base, note: 'new', noted: 200 }]);
  const same = merge(was, { cards: [{ ...base, note: 'old', noted: 300 }], groups: [] });
  expect(same.done).toEqual({ added: 0, updated: 1, kept: 0 });
  expect(same.write.cards).toEqual([{ ...base, note: 'old', noted: 300 }]);
  const nothing = merge(was, { cards: [{ ...base, note: 'old', noted: 100 }], groups: [] });
  expect(nothing.write.cards).toEqual([]);
  expect(nothing.done).toEqual({ added: 0, updated: 0, kept: 1 });
});

test('loading adds, takes the later version, leaves a card in its group and loses nothing', () => {
  const was: Collection = {
    cards: [saved(0, { title: 'here', changed: 300, groups: ['mine'] }), saved(1, { title: 'here' }), saved(3)],
    groups: [{ id: 'mine', name: 'Моё', made: 1 }],
  };
  const file: Collection = {
    cards: [saved(0, { title: 'file', groups: ['g1'] }), saved(1, { title: 'file', changed: 400 }), saved(2)],
    groups: [group],
  };
  file.cards.push(saved(4, { groups: ['g1'] }));
  const { write, done } = merge(was, file),
    by = (i: number) => write.cards.find(c => c.page === saved(i).page);
  expect(done).toEqual({ added: 2, updated: 1, kept: 1 });
  expect(by(0)).toBeUndefined(); // later here, and it stays in its group
  expect(by(1)?.title).toBe('file');
  expect(by(2)).toEqual(saved(2));
  expect(by(3)).toBeUndefined();
  expect(write.groups).toEqual([group]);
  // Its only card stays elsewhere, so the group does not come empty.
  expect(merge(was, { cards: [file.cards[0]], groups: [group] }).write.groups).toEqual([]);
});

test('a card made only from its address stays known as such', () => {
  const cards = unpack(pack({ cards: [saved(0, { early: true }), saved(1)], groups: [] })).cards;
  expect(cards.map(c => c.early)).toEqual([true, undefined]);
});

test('a made-up look never takes the place of a real card, whichever is newer', () => {
  const real = saved(0, { title: 'real', changed: 100, groups: ['g1'] }),
    early = saved(0, { title: 'made up', changed: 900, groups: ['mine'], early: true });
  const loaded = merge(
    { cards: [early], groups: [{ id: 'mine', name: 'Mine', made: 1 }] },
    { cards: [real], groups: [group] },
  );
  expect(loaded.done).toEqual({ added: 0, updated: 1, kept: 0 });
  expect(loaded.write.cards).toEqual([{ ...real, groups: ['mine'] }]);
  const stays = merge({ cards: [real], groups: [group] }, { cards: [{ ...early, groups: [] }], groups: [] });
  expect(stays.done).toEqual({ added: 0, updated: 0, kept: 1 });
  expect(stays.write.cards).toEqual([]);
});

test('a title given by the person comes back from a file, and the later one wins', () => {
  const base = saved(0, { title: 'Page' }),
    given = { ...base, called: 'Mine', renamed: 100 };
  expect(unpack(pack({ cards: [given], groups: [] })).cards).toEqual([given]);
  const load = (was: SavedCard, file: SavedCard) =>
    merge({ cards: [was], groups: [] }, { cards: [file], groups: [] }).write.cards;
  // Whichever card is newer, and whatever its page is called by now.
  const newer = { ...base, title: 'New page', changed: 900 };
  expect(load(given, newer)).toEqual([{ ...newer, called: 'Mine', renamed: 100 }]);
  expect(load(newer, given)).toEqual([{ ...newer, called: 'Mine', renamed: 100 }]);
  expect(load(given, { ...base, called: '', renamed: 200 })).toEqual([{ ...base, called: '', renamed: 200 }]);
  expect(load(given, { ...base, called: 'Old', renamed: 50 })).toEqual([]);
  const early: SavedCard = { ...given, early: true };
  expect(load(early, base)).toEqual([given]);
});

test('a deleted card is not lost to an older one from a file', () => {
  const was: Collection = { cards: [], groups: [group] },
    gone = [
      saved(0, { title: 'tuned', changed: 900, note: 'mine', noted: 900, groups: ['g1'] }),
      saved(1, { note: 'mine', noted: 100 }),
    ],
    file = [saved(0, { note: 'old', noted: 5 }), saved(1, { changed: 300, title: 'later' }), saved(2)],
    { write, done } = merge(was, { cards: file, groups: [] }, gone);
  expect(done).toEqual({ added: 3, updated: 0, kept: 0 });
  expect(write.cards).toEqual([gone[0], { ...file[1], note: 'mine', noted: 100 }, file[2]]);
});

test('a pin comes with the file, and of two the later one stays', () => {
  const pinned = saved(0, { pinned: true, pinnedAt: 50 }),
    file: Collection = { cards: [pinned], groups: [{ ...group, pinned: true, pinnedAt: 7 }] };
  expect(unpack(pack(file))).toMatchObject(file);
  expect(merge({ cards: [saved(0)], groups: [] }, file).write.cards[0]).toMatchObject({ pinned: true, pinnedAt: 50 });
  const out = saved(0, { pinned: false, pinnedAt: 60 });
  expect(merge({ cards: [out], groups: [] }, file).write.cards).toEqual([]);
  expect(merge({ cards: [pinned], groups: [] }, { cards: [out], groups: [] }).write.cards[0].pinned).toBe(false);
});
