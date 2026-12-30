import { expect, test } from 'bun:test';
import { groupCards, type Item } from '../../src/hub/groups';

const item = (page: string, more = {}) => ({ card: { page, home: page, groups: [], ...more } }) as unknown as Item,
  groups = [
    { id: 'a', name: 'A', made: 2 },
    { id: 'b', name: 'B', made: 1, pinned: true, pinnedAt: 5 },
  ];

test('pinned packs and cards come first, the earliest pin before the others', () => {
  const items = [
      item('new'),
      item('late', { pinned: true, pinnedAt: 9 }),
      item('packed', { pinned: true, pinnedAt: 3, groups: ['a'] }),
      item('out', { pinned: false, pinnedAt: 12 }),
    ],
    { packs, loose, pinned } = groupCards('all', items, groups);
  expect(packs.map(p => p.name)).toEqual(['B', 'A']);
  expect(loose.map(c => c.card.page)).toEqual(['packed', 'late', 'new', 'out']);
  expect(pinned).toEqual([1, 2]);
  // It is still in its pack.
  expect(packs[1].list).toEqual([items[2]]);
  expect(groupCards('site', items, groups).pinned).toEqual([0, 0]);
});
