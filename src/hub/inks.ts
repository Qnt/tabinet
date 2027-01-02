// The colors of the collection that are drawn on the graphics card, outside the style sheet. Keep them in step with
// src/card/palette.css and hub.css. Pairs are for the light theme and the dark one.
export type Ink = readonly [number, number, number];
type Glass = readonly [number, number, number, number];
type Pair<T> = readonly [T, T];

export const INKS: {
  mark: Pair<Ink>;
  pin: { edge: Pair<Ink>; glare: Pair<Ink> };
  plain: Pair<Ink>;
  dyes: Pair<readonly Ink[]>;
  sheet: Pair<Ink>;
  glass: Pair<Glass>;
} = {
  /** What is chosen: --accent in palette.css. */
  mark: [
    [0.259, 0.427, 0.2],
    [0.62, 0.796, 0.471],
  ],
  /** The pin of a card, its head is of the same color as the mark. */
  pin: {
    edge: [
      [0.075, 0.239, 0],
      [0.42, 0.584, 0.267],
    ],
    glare: [
      [0.486, 0.667, 0.427],
      [0.898, 1, 0.824],
    ],
  },
  /** Folders: plain for packs that make themselves, colored for the person's own. */
  plain: [
    [0.945, 0.949, 0.933],
    [0.275, 0.286, 0.247],
  ],
  dyes: [
    [
      [0.514, 0.643, 0.443],
      [0.847, 0.835, 0.592],
      [0.831, 0.604, 0.6],
      [0.596, 0.51, 0.396],
      [0.659, 0.796, 0.839],
    ],
    [
      [0.231, 0.345, 0.161],
      [0.502, 0.49, 0.259],
      [0.502, 0.298, 0.298],
      [0.314, 0.239, 0.133],
      [0.333, 0.463, 0.502],
    ],
  ],
  /** The sheet of an opened pack. */
  sheet: [
    [0.973, 0.976, 0.965],
    [0.184, 0.196, 0.157],
  ],
  /** The tint of the bars: opaque enough for words over any card. */
  glass: [
    [0.973, 0.976, 0.965, 0.64],
    [0.153, 0.161, 0.125, 0.72],
  ],
};
