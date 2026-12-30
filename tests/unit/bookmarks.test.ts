import { expect, test } from 'bun:test';
import samples from '../../playground/samples.json';
import { roll } from '../../src/card/entry';
import type { Portrait } from '../../src/engine/types';
import { bring, foldersOf, type Node, planOf, settle, withPages } from '../../src/hub/bookmarks';
import { borrow, titled } from '../../src/hub/borrow';
import { namesOf, titleIn } from '../../src/page/names';
import type { Collection, SavedCard } from '../../src/store/cards';

const link = (url: string, title = url): Node => ({ url, title });
const TREE: Node[] = [
  {
    title: '',
    children: [
      {
        title: 'Bookmarks bar',
        children: [
          link('https://a.com/?utm_source=x#top', ' A '),
          link('https://a.com/'),
          link('javascript:alert(1)'),
          link('chrome://settings/'),
          { title: 'Work', children: [link('https://b.com/'), { title: 'Work', children: [link('https://c.com/')] }] },
          { title: 'Empty', children: [{ title: 'Emptier', children: [] }] },
          { title: ' ', children: [link('https://b.com/')] },
        ],
      },
      { title: 'Other bookmarks', children: [] },
    ],
  },
];
const portrait = (samples as unknown as Portrait[])[0];
const card = (page: string, groups: string[] = [], made = 100): SavedCard => ({
  card: roll(portrait, 0),
  pins: [],
  v: 2,
  page,
  site: 'a.com',
  title: page,
  made,
  changed: made,
  icon: '',
  groups,
  portrait,
});
/** What the database would hold afterwards. */
function after(was: Collection, next: ReturnType<typeof bring>): Collection {
  const cards = new Map([...was.cards, ...next.cards].map(c => [c.page, c])),
    groups = new Map([...was.groups, ...next.groups].map(g => [g.id, g]));
  return { cards: [...cards.values()], groups: [...groups.values()] };
}
const folders = foldersOf(TREE).flatMap(withPages),
  run = (was: Collection, chosen = folders) => {
    const ready = planOf(chosen, was).fresh.map(f => card(f.mark.page, [], 1000)),
      done = settle(was, chosen, ready);
    return { ...done, done, now: after(was, bring(was, done)) };
  };

test('folders keep only web pages, each once, and lose empty ones', () => {
  expect(folders.map(f => [f.name, f.marks.map(m => m.page), f.root])).toEqual([
    ['Bookmarks bar', ['https://a.com/'], true],
    ['Work', ['https://b.com/'], false],
    ['Work', ['https://c.com/'], false],
    ['Folder', ['https://b.com/'], false],
  ]);
  expect(folders[0].marks[0].title).toBe('A');
});

test('every folder is a pack, the bookmarks bar is none, one page has one card', () => {
  const { packs, now } = run({ cards: [], groups: [] });
  expect(packs.map(g => g.name)).toEqual(['Work', 'Work']); // the page of the third one is in the first
  const at = (page: string) => now.cards.find(c => c.page === page)?.groups;
  expect(at('https://a.com/')).toEqual([]);
  expect(at('https://b.com/')).toEqual([packs[0].id]);
  expect(at('https://c.com/')).toEqual([packs[1].id]);
});

test('importing once more changes nothing', () => {
  const { now } = run({ cards: [], groups: [] }),
    again = run(now);
  expect(again.done).toEqual({ made: [], joined: new Map(), packs: [] });
  expect(again.now).toEqual(now);
});

test('a saved card stays in its pack', () => {
  const was: Collection = {
      cards: [card('https://b.com/', ['mine'])],
      groups: [{ id: 'mine', name: 'Mine', made: 1 }],
    },
    { made, now } = run(was);
  expect(made.map(c => c.page)).toEqual(['https://a.com/', 'https://c.com/']);
  expect(now.cards.find(c => c.page === 'https://b.com/')?.groups).toEqual(['mine']);
});

test('a folder goes on with the pack of its name', () => {
  const was: Collection = { cards: [], groups: [{ id: 'old', name: 'Work', made: 1 }] },
    { packs, now } = run(was, folders.slice(1, 2));
  expect(packs).toEqual([]);
  expect(now.cards[0].groups).toEqual(['old']);
});

test('names come from the title as on the page itself', () => {
  const names = (title: string, url: string, said?: string[]) => {
    const { name, title: rest } = namesOf(title, new URL(url), said);
    return [name, rest];
  };
  expect(names('Ukiyo-e - Wikipedia', 'https://en.wikipedia.org/wiki/Ukiyo-e')).toEqual(['Wikipedia', 'Ukiyo-e']);
  expect(names('', 'https://www.bbc.co.uk/news')).toEqual(['Bbc', '']);
  expect(names('GitHub', 'https://github.com/')).toEqual(['GitHub', '']);
  expect(names('Anything', 'https://a.com/x', ['Said'])).toEqual(['Said', 'Anything']);
});

test('of packs with one name a folder goes on with its own', () => {
  const { now } = run({ cards: [], groups: [] }),
    fresh = { page: 'https://new.com/', href: 'https://new.com/', title: '' };
  for (const i of [1, 2]) {
    const folder = { ...folders[i], marks: [...folders[i].marks, fresh] },
      plan = planOf([folder], now);
    expect(plan.packs).toEqual([]);
    expect(plan.joined.size).toBe(0);
    expect(now.cards.find(c => c.page === folder.marks[0].page)?.groups).toContain(plan.fresh[0].groups[0]);
  }
});

test('a bookmark keeps its whole title, only the name of the site goes', () => {
  const title = (whole: string, url: string) => titleIn(whole, namesOf(whole, new URL(url)));
  const same = ['Recipes: grandma apple pie', 'TODO | call the bank', 'GitHub', 'a - b - c', '- | -'];
  for (const t of same) expect(title(t, 'https://github.com/x')).toBe(t);
  expect(title('Ukiyo-e - Wikipedia', 'https://en.wikipedia.org/wiki/Ukiyo-e')).toBe('Ukiyo-e');
  expect(title('GitHub: a tool | for work', 'https://github.com/x')).toBe('a tool | for work');
  expect(title('One | Two | GitHub', 'https://github.com/x')).toBe('One | Two');
});

test('the page gives its title only to a card that had none of its own', () => {
  const site = { ...portrait, name: 'Site', title: 'Its title' },
    page = 'https://www.a.com/some-long_page.html?token=1';
  expect(titled({ page, title: 'My own' }, site)).toBe('My own');
  expect(titled({ page, title: 'Some long page' }, site)).toBe('Its title');
  expect(titled({ page: 'https://a.com/', title: 'A' }, { ...site, title: '' })).toBe('Site');
});

test('what another tab did while the cards were being made is taken into account', () => {
  const chosen = folders.slice(1, 3),
    empty: Collection = { cards: [], groups: [] },
    ready = planOf(chosen, empty).fresh.map(f => card(f.mark.page));
  // The same folders were imported there.
  expect(settle(run(empty, chosen).now, chosen, ready)).toEqual({ made: [], joined: new Map(), packs: [] });
  // One of the pages got a card there: it stays as it is and only joins the pack.
  const late: Collection = { cards: [card('https://b.com/', [], 7)], groups: [] },
    done = settle(late, chosen, ready);
  expect(bring(late, done).cards.find(c => c.page === 'https://b.com/')).toMatchObject({
    made: 7,
    groups: [done.packs[0].id],
  });
});

test('a route names its card, and gives it a look of its own', () => {
  const look = (page: string) => borrow(new URL(page));
  expect(look('https://a.com/#/docs/getting-started?x=1').title).toBe('Getting started');
  expect(look('https://a.com/#/one').colors).not.toEqual(look('https://a.com/#/two').colors);
  expect(namesOf('Inbox', new URL('https://a.com/#/inbox'))).toEqual({ host: 'a.com', name: 'A', title: 'Inbox' });
});

test('a deleted card comes back with an import instead of a made-up one', () => {
  const was: Collection = { cards: [], groups: [{ id: 'mine', name: 'Mine', made: 1 }] },
    ready = planOf(folders, was).fresh.map(f => ({ ...card(f.mark.page), early: true })),
    old = { ...card('https://b.com/', ['mine'], 7), note: 'why', noted: 8 },
    { made } = settle(was, folders, ready, [old]);
  expect(made).toHaveLength(3);
  expect(made.find(c => c.page === old.page)).toEqual(old);
});
