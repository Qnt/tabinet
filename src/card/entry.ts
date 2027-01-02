// What is kept for a page besides its portrait: the design itself and the keys the person has fixed by hand.
import * as Cards from '../engine/cards';
import type { Card, Portrait } from '../engine/types';

export interface Entry {
  card: Card;
  pins: string[];
  /** Version of the entry. */
  v?: number;
}

/** Name and colours fit every material. */
export const common = (key: string) => key === 'name' || key.startsWith('colors.');
export const { roll, styleFor } = Cards;

/**
 * A stored entry made fit for this version. A card in a material that is no longer offered gets another one and keeps its name and colours.
 * The edge and the language of the print could be chosen once; now every card has the edge of its material and is printed in English.
 */
export function mend(entry: Entry | null | undefined, portrait: Portrait | undefined): Entry | null {
  const c = entry?.card;
  if (!entry || !c || !portrait) return null;
  const pins = (entry.pins || []).filter(k => k !== 'edge' && k !== 'lang');
  if (Cards.STYLES.some(x => x[0] === c.style)) return { card: Cards.clean(c), pins, v: 2 };
  return { card: roll(portrait, c.seed, { name: c.name, colors: c.colors }), pins: pins.filter(common), v: 2 };
}

/** A card with a made-up look, now made from its page: name, colours and layout are those of the page; the material and its details stay, so it is still the same card. */
export function remade(card: Card, site: Portrait): Card {
  const auto = roll(site, 0, { style: card.style }),
    out = { ...card, name: auto.name, colors: auto.colors } as Card;
  // Two details follow from the page itself: rings need a picture to start from, and a dark site is painted at night.
  if (out.style === 'engraving' && auto.style === 'engraving' && auto.lines === 'waves') out.lines = 'waves';
  if (out.style === 'water' && auto.style === 'water' && auto.time === 'night') out.time = 'night';
  return out;
}
