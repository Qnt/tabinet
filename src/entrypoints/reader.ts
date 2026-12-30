// Runs in the page after the click and changes nothing in it.
import type { PageRead } from '../overlay/messages';
import { readPortrait } from '../page/portrait';
export default defineUnlistedScript((): PageRead => {
  const blocks: PageRead['blocks'] = [];
  return { blocks, portrait: readPortrait(blocks), loaded: !!globalThis.__siteCard, rendered: !!globalThis.__cardArt };
});
