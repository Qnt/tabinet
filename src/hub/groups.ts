import { type Group, oneGroup, pinnedOf } from '../store/cards';
import { type HubCard, monthOf } from './source';
/** What the cards are packed by. In `all` there are only the packs that the person made. */
export type Axis = 'all' | 'topic' | 'site' | 'month';
/** A card on the screen. A pinned card that lies in a pack is seen in both places: there it has a double. */
export interface Item {
  id: number;
  card: HubCard;
  of: Item | null;
  /** Its numbers in the arrays below. */
  at: number;
  picture: string;
  sharp: number;
  /** Share of the sharp picture in what is seen. */
  clear: number;
  z: number;
  on: boolean;
  pack: Pack | null;
  /** Lies in a pack below its top card. */
  under: boolean;
  /** How far it leans to the pointer. */
  lean: [number, number];
  words: string;
}
export interface Pack {
  key: string;
  name: string;
  list: Item[];
  own: Group | null;
}
const by = (list: Item[], key: (c: Item) => string) => {
  const all = new Map<string, Item[]>();
  for (const c of list) {
    const k = key(c),
      l = all.get(k);
    if (l) l.push(c);
    else all.set(k, [c]);
  }
  return [...all];
};
const month = (c: HubCard) => monthOf(c.made);
/** In `all` the pinned packs and cards come first in their lists, and `pinned` tells how many they are. A pinned card is there although it also lies in a pack. */
export function groupCards(a: Axis, items: Item[], groups: Group[]) {
  let packs: Pack[],
    loose: Item[],
    pinned: [packs: number, loose: number] = [0, 0];
  if (a === 'all') {
    const mine = new Map<string, Item[]>(groups.map(g => [g.id, []]));
    loose = [];
    for (const c of items) {
      const [id] = oneGroup(c.card.groups, mine);
      if (id) mine.get(id)?.push(c);
      else if (!c.card.pinned) loose.push(c);
    }
    const first = pinnedOf(groups, g => g),
      cards = pinnedOf(items, c => c.card);
    pinned = [first.length, cards.length];
    loose = [...cards, ...loose];
    packs = [...first, ...groups.filter(g => !g.pinned)].map(g => ({
      key: `own ${g.id}`,
      name: g.name,
      own: g,
      list: mine.get(g.id) ?? [],
    }));
  } else {
    const key = (c: Item) => (a === 'topic' ? c.card.topic : a === 'site' ? c.card.home : month(c.card)),
      all = by(items, key).map(([k, list]) => ({ key: `${a} ${k}`, name: k, own: null, list }));
    if (a !== 'month') all.sort((p, q) => q.list.length - p.list.length);
    // One page is not a pack.
    packs = all.filter(p => p.list.length > 1);
    loose = all.filter(p => p.list.length < 2).flatMap(p => p.list);
  }
  return { packs, loose, pinned };
}
