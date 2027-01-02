import type { Entry } from '../card/entry';
import type { Portrait, Style, Tile } from '../engine/types';
import type { SavedCard } from '../store/cards';

/** What the reader brings from the page. */
export interface PageRead {
  blocks: Tile[];
  portrait: Portrait;
  /** The overlay's script is on the page since an earlier click. */
  loaded: boolean;
  rendered?: boolean;
}

/** From the background to the overlay. */
export interface OpenData {
  /** Screenshot as a data address. */
  shot: string;
  blocks: Tile[];
  portrait: Portrait;
  /** Key of the page; empty when the address is not on the web, such a card is not stored. */
  page: string;
  /** The card this page already has. */
  saved: SavedCard | null;
  /** What the person wrote about the page while its card had only a made-up look. */
  note?: string;
}

/** From the background to the overlay while the page is being photographed: what is known of the card already. */
export interface ExpectData extends Pick<OpenData, 'page'> {
  site: Pick<Portrait, 'host' | 'path'>;
  /** The material of the card this page already has. */
  style?: Style;
}

/** From the overlay to the background: keep this card. The answer is whether it is stored. */
export interface SaveMessage {
  kind: 'save';
  page: string;
  entry: Entry;
  /** What this card is drawn from: the page as it was when the card was made. */
  portrait: Portrait;
  /** What the person wrote about a card just made; nothing if they left it as it was. */
  note?: string;
}

/** From the overlay to the background: open the collection at the card of this page. */
export interface HubMessage {
  kind: 'hub';
  page: string;
}

/** From the overlay to the background: the new card has flown to the icon. */
export interface LandedMessage {
  kind: 'landed';
  /** The light of the card: red, green, blue from 0 to 255 and opacity. The badge does not read every CSS color. */
  color: [number, number, number, number];
}

/** From the window under the icon to the background: show the card over the page, or put the page back. */
export interface PopupMessage {
  kind: 'make';
  tab: number;
}

/** A card made of the page but not shown. */
export type Made = Pick<SaveMessage, 'entry' | 'portrait'>;

interface OverlayApi {
  /** Starts the graphics and compiles the material for an `open` that follows. Nothing is put on the page yet. */
  expect(data: ExpectData): void;
  /** Nothing happens if the page has moved on since it was read; the same goes for `make`. */
  open(data: OpenData): Promise<void>;
  /** The same card that `open` would begin with. */
  make(data: OpenData): Promise<Made | undefined>;
  /** Stores the new card that is open, as its own button does. Nothing: there is no such card. */
  keep(): Promise<boolean> | undefined;
  /** Something is open. */
  readonly shown: boolean;
  /** Puts the page back. False: nothing was open. */
  close(): boolean;
}

declare global {
  var __siteCard: OverlayApi | undefined;
}
