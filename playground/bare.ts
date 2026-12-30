// The card without a site under it, as the hub shows it. Only for tests/browser/bare.ts, not part of the prototype.
import '../src/card/card.css';
import markup from '../src/card/card.html?raw';
import { type Entry, roll } from '../src/card/entry';
import { createCardView, type Mode } from '../src/card/view';
import type { Portrait } from '../src/engine/types';
import portraits from './samples.json';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
$('room').insertAdjacentHTML('beforeend', markup);
const all = portraits as unknown as Portrait[],
  cards: Entry[] = all.map(p => ({ card: roll(p, 3), pins: [], v: 2 }));
let at = 0;
const log: string[] = [];
const view = createCardView(
  {
    $,
    portrait: () => all[at],
    fresh: () => all[at],
    get: () => cards[at],
    set: e => {
      cards[at] = e;
    },
    made: () => undefined,
    save() {
      log.push('save');
      return undefined;
    },
    changed() {},
    mode: (m: Mode) => log.push(m),
    failed: () => log.push('failed'),
    closed: () => log.push('closed'),
    actions: [
      {
        id: 'bin',
        label: 'Delete',
        icon: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 6h12M8 6V4h4v2M6 6l.7 10h6.6L14 6"/></svg>',
        run: () => log.push('bin'),
      },
    ],
  },
  { bare: true },
);
const lab = {
  view,
  log,
  cards,
  first: structuredClone(cards[5].card),
  pick(i: number) {
    at = i;
    return view.take();
  },
};
export type Lab = typeof lab;
Object.assign(window, { lab });
