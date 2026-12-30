import '../../hub/fonts.css';
import '../../hub/hub.css';
import '../../hub/sheet.css';
import '../../hub/importer.css';
import '../../hub/deleted.css';
import '../../hub/remake.css';
import { renderer } from '../../engine/resources';
import { createCloud } from '../../hub/cloud';
import { createDeleted } from '../../hub/deleted';
import { createHub } from '../../hub/hub';
import markup from '../../hub/hub.html?raw';
import { createImporter } from '../../hub/importer';
import { createKept } from '../../hub/kept';
import { createRemaker } from '../../hub/remake';
import { NAME } from '../../name';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
// Keep the collection's overrides after the shared card styles.
const style = document.createElement('style');
style.textContent = renderer().cardCss;
document.head.prepend(style);
document.title = `${NAME}: card collection`;
document.body.insertAdjacentHTML('afterbegin', markup);
$('room').insertAdjacentHTML('beforeend', renderer().markup);

// The address after # is the page whose card has to be shown, see src/entrypoints/background.ts.
function asked() {
  const page = decodeURIComponent(location.hash.slice(1));
  if (page) history.replaceState(null, '', location.pathname);
  return page;
}
try {
  const source = await createKept(),
    hub = await createHub($, source),
    show = () => {
      const page = asked();
      if (page) hub.reveal(page);
    };
  createDeleted($, hub, source);
  // Only Chrome is promised the permissions, see wxt.config.ts.
  if (import.meta.env.CHROME) createImporter($, hub, source, createRemaker($, hub));
  if (import.meta.env.CHROME) createCloud($, hub);
  show();
  addEventListener('hashchange', show);
  Object.assign(globalThis, { hub }); // for tests/browser/hub.ts
} catch (e) {
  console.error(e);
  $('empty').textContent =
    e instanceof Error && e.message === 'WebGL 2'
      ? 'Your browser didn’t turn on WebGL 2, and the cards need it. Turn on hardware acceleration in the browser settings and reload the page.'
      : 'The collection didn’t open. Reload the page.';
}
