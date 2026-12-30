// Runs in the page after the click and changes nothing in it.
import type { PageRead } from '../overlay/messages';
import { readPortrait } from '../page/portrait';
export default defineUnlistedScript(
  (): PageRead => ({ blocks: [], portrait: readPortrait(), loaded: !!globalThis.__siteCard }),
);
