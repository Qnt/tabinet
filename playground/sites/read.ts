// Runs inside an invented page and returns what the extension would read from it.
import type { Tile } from '../../src/engine/types';
import { readPortrait } from '../../src/page/portrait';

export function read() {
  const tiles: Tile[] = [];
  return { portrait: readPortrait(tiles), tiles };
}
