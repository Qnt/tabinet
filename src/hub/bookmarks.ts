// Bookmarks of the browser as folders to choose from, and what the collection gets from the chosen ones. Nothing here asks the browser or writes.
import { pageKey } from '../store/address';
import { type Collection, type Group, oneGroup, type SavedCard } from '../store/cards';

interface Mark {
  /** See `pageKey`. */
  page: string;
  href: string;
  title: string;
}
export interface Folder {
  name: string;
  /** Pages that lie in the folder itself, each once. */
  marks: Mark[];
  inner: Folder[];
  /** The bookmarks bar and the like: their own pages come without a pack. */
  root: boolean;
}
/** The part of `chrome.bookmarks.BookmarkTreeNode` that is read. */
export interface Node {
  title: string;
  url?: string;
  children?: Node[];
}

function markOf({ url = '', title }: Node): Mark | null {
  try {
    const page = pageKey(url);
    return page ? { page, href: url, title: title.trim() } : null;
  } catch {
    return null; // not an address
  }
}
function folderOf(node: Node, root: boolean): Folder | null {
  const marks = new Map<string, Mark>(),
    inner: Folder[] = [];
  for (const child of node.children ?? []) {
    if (child.children || child.url === undefined) {
      const f = folderOf(child, false);
      if (f) inner.push(f);
      continue;
    }
    const m = markOf(child);
    if (m && !marks.has(m.page)) marks.set(m.page, m);
  }
  if (!marks.size && !inner.length) return null;
  return { name: node.title.trim() || 'Folder', marks: [...marks.values()], inner, root };
}
/** `tree` is what `chrome.bookmarks.getTree` gives. Folders without web pages are left out. */
export const foldersOf = (tree: Node[]): Folder[] =>
  tree.flatMap(top => (top.children ?? []).map(n => folderOf(n, true)).filter(f => f !== null));

/** The folder and the ones in it that hold pages themselves. */
export const withPages = (f: Folder): Folder[] => [...(f.marks.length ? [f] : []), ...f.inner.flatMap(withPages)];

interface Plan {
  /** Pages without a card yet, with the pack their cards go to. */
  fresh: { mark: Mark; groups: string[] }[];
  /** Cards that are there already: the pack they are added to, by page. */
  joined: Map<string, string[]>;
  packs: Group[];
}
const nameOf = (f: Folder) => f.name.slice(0, 40).trim();
/** Imported once more, a folder goes on with its pack. Of packs with one name it is the one that holds the most of its pages; two folders never share a pack. */
function packsOf(chosen: readonly Folder[], known: Map<string, SavedCard>, groups: Group[]): Map<Folder, string> {
  const pairs: { f: Folder; g: Group; shared: number }[] = [];
  for (const f of chosen) {
    if (f.root || !f.marks.length) continue;
    for (const g of groups)
      if (g.name === nameOf(f))
        pairs.push({ f, g, shared: f.marks.filter(m => known.get(m.page)?.groups.includes(g.id)).length });
  }
  pairs.sort((a, b) => b.shared - a.shared || b.g.made - a.g.made);
  const own = new Map<Folder, string>(),
    taken = new Set<string>();
  for (const { f, g } of pairs) {
    if (own.has(f) || taken.has(g.id)) continue;
    own.set(f, g.id);
    taken.add(g.id);
  }
  return own;
}
/** What the pages of these folders bring. A card is in one pack: a page in several folders goes to the first, a card that is in a pack stays there; the pages of inner folders are not counted. */
export function planOf(chosen: readonly Folder[], { cards, groups }: Collection, now = Date.now()): Plan {
  const known = new Map(cards.map(c => [c.page, c])),
    fresh = new Map<string, Plan['fresh'][number]>(),
    joined: Plan['joined'] = new Map(),
    packs: Group[] = [],
    there = new Set(groups.map(g => g.id)),
    own = packsOf(chosen, known, groups);
  for (const f of chosen) {
    let id = own.get(f) ?? '';
    // Only when there is a card for it.
    const pack = () => {
      if (!id) {
        id = crypto.randomUUID();
        packs.push({ id, name: nameOf(f), made: now - packs.length });
      }
      return [id];
    };
    for (const mark of f.marks) {
      const card = known.get(mark.page);
      if (card) {
        if (!f.root && !joined.has(mark.page) && !oneGroup(card.groups, there).length) joined.set(mark.page, pack());
        continue;
      }
      const one = fresh.get(mark.page) ?? { mark, groups: [] };
      if (!f.root && !one.groups.length) one.groups = pack();
      fresh.set(mark.page, one);
    }
  }
  return { fresh: [...fresh.values()], joined, packs };
}

export interface Import extends Pick<Plan, 'joined' | 'packs'> {
  made: SavedCard[];
}
/** `ready` are cards made ahead. Another tab may have imported the same folder or deleted a pack since, so the plan is made anew. A page whose card was deleted gets that card back, with its design and note, instead of a made-up one. */
export function settle(
  was: Collection,
  chosen: readonly Folder[],
  ready: readonly SavedCard[],
  gone: readonly SavedCard[] = [],
): Import {
  const cards = new Map(ready.map(c => [c.page, c])),
    back = new Map(gone.map(c => [c.page, c])),
    there = new Set(was.groups.map(g => g.id)),
    { fresh, joined, packs } = planOf(chosen, was),
    made = fresh.flatMap(({ mark, groups }) => {
      const old = back.get(mark.page);
      if (old) {
        const own = oneGroup(old.groups, there);
        return [{ ...old, groups: own.length ? own : groups }];
      }
      const c = cards.get(mark.page);
      return c ? [{ ...c, groups }] : [];
    });
  return { made, joined, packs };
}
export function bring(was: Collection, { made, joined, packs }: Import): Collection {
  const changed = was.cards.flatMap(c => {
    const ids = joined.get(c.page);
    return ids ? [{ ...c, groups: ids }] : [];
  });
  return { cards: [...made, ...changed], groups: packs };
}
