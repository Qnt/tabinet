// What the hub needs from the place where the cards are kept. The extension keeps them in its database, the prototype page has a sample.
import type { Entry } from '../card/entry';
import type { Portrait } from '../engine/types';
import type { DeletedCard, Group, SavedCard } from '../store/cards';
import type { Folder } from './bookmarks';

export interface HubCard extends SavedCard {
  /** What the site is called: Wikipedia, not en.wikipedia.org. */
  home: string;
  topic: string;
  /** The site's icon is nearly white and needs a dark ground. */
  pale?: boolean;
}

/** `bring` fails with this when the collection has filled up since the folders were chosen; nothing is written then. */
export const NO_ROOM = 'no room';
/** What an import did. */
export interface Brought {
  cards: number;
  packs: number;
}
/** What came of saving or loading a file. What is `fine` can be seen by itself and is only said aloud, the rest has to be told. */
export interface Outcome {
  text: string;
  fine?: boolean;
}

export type GoneCard = HubCard & Pick<DeletedCard, 'deleted'>;

export interface HubSource {
  /** Cards know their topics. */
  topics: boolean;
  read(): Promise<{ cards: HubCard[]; groups: Group[] }>;
  /** `fn` hears that the cards were changed somewhere else. */
  watch?(fn: () => void): void;
  /** False after a thumbnail lookup finds a missing or outdated picture. */
  ready(card: HubCard): boolean;
  /** Cards with the same answer share one picture. It changes when the card looks different. */
  picture(card: HubCard): string;
  /** A picture of 168 by 200, or nothing. The hub closes bitmaps. */
  small(card: HubCard): Promise<TexImageSource | null>;
  /** A picture of 420 by 500 with premultiplied colours, or nothing. The hub closes it. */
  sharp(card: HubCard): Promise<ImageBitmap | null>;
  icon(card: HubCard): Promise<CanvasImageSource | null>;

  // Each of these takes what it needs from the card at once and is done when that is stored.
  /** The design was changed; `picture` is 420 by 500 and belongs to the source from now on. */
  redrawn(card: HubCard, picture: HTMLCanvasElement): Promise<void>;
  save(card: HubCard, entry: Entry, portrait: Portrait): Promise<void>;
  /** They can be brought back for some time, see `deleted`. */
  remove(cards: HubCard[]): Promise<void>;
  /** The cards deleted in the last 30 days, the latest first. */
  deleted(): Promise<GoneCard[]>;
  /** Puts deleted cards back. Gives the pages it was done to, or how many cards there is room for when that is too few. */
  restore(pages: string[]): Promise<string[] | number>;
  /** Deletes them for good. */
  erase(pages: string[]): Promise<void>;
  putGroup(group: Group): Promise<void>;
  removeGroup(group: Group): Promise<void>;
  /** The card's `groups` have changed. */
  regroup(cards: HubCard[]): Promise<void>;
  /** The cards were pinned, or their pins taken out. */
  pin(cards: HubCard[]): Promise<void>;
  /** The person's note on the back of the card, with its time, was changed. */
  note(card: HubCard): Promise<void>;
  /** The title that the person gave the card, with its time, was changed. */
  rename(card: HubCard): Promise<void>;

  /** Cards and packs for the chosen folders of bookmarks, all in one step. `icon` gives the icon of a page as a data address, or ''. */
  bring?(chosen: Folder[], icon: (page: string) => Promise<string>): Promise<Brought>;

  /** Makes a card with a made-up look from its page: changes `card` and stores it. False if it has been changed or deleted meanwhile. */
  remake?(card: HubCard, site: Portrait, icon: string): Promise<boolean>;

  /** Writes the collection to a file, reads it from one. */
  backup(): Promise<Outcome>;
  load(file: File): Promise<Outcome>;
}

// Made once: the first of them costs a phone a visible pause.
const DAY = new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'long' }),
  FULL = new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'long', year: 'numeric' }),
  MONTH = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' });
/** "December 2026". */
export const monthOf = (made: number) => MONTH.format(made);
/** "December 12", with the year when it is another one. */
export function dayOf(made: number): string {
  return (new Date(made).getFullYear() === new Date().getFullYear() ? DAY : FULL).format(made);
}
