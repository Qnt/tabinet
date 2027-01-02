// Lies on top of the open page while the card is shown. The page itself is not changed; closing releases everything.
import { decodeBase64 } from '../bytes';
import { type Entry, roll, styleFor } from '../card/entry';
import { refit } from '../card/photo';
import type { CardView } from '../card/view';
import { renderer } from '../engine/resources';
import type { Portrait } from '../engine/types';
import { NAME } from '../name';
import { readPixels } from '../page/pixels';
import { publicAddress, samePlace } from '../store/address';
import type { ExpectData, HubMessage, LandedMessage, Made, OpenData, SaveMessage } from './messages';
import css from './overlay.css?inline';

const roomMarkup = () => `<div id="room">
  <canvas id="stage" role="img" aria-label="Website"></canvas>
  <p id="note" hidden role="status">3D graphics could not start on this page. Click to close.</p>
  ${renderer().markup}
</div>`;
let shut: (() => void) | null = null, // at once
  leave: (() => void) | undefined, // with the way back to the site
  store: (() => Promise<boolean> | undefined) | undefined;

/** The photo and the window it was taken in. */
async function develop(shot: string, { vw, vh }: Portrait) {
  const bytes = decodeBase64(shot.slice(shot.indexOf(',') + 1)),
    photo = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }));
  return { photo, from: { w: vw, h: vh, ratio: devicePixelRatio } };
}
/** The part of the window that is not under a scroll bar: the photo includes the bar, the overlay does not cover it. */
const plain = (page: number, all: number) => (all / page > 1 && all / page < 1.1 ? page : all);
function prepare({ photo, from }: Awaited<ReturnType<typeof develop>>, blocks: OpenData['blocks']) {
  const { clientWidth, clientHeight } = document.documentElement,
    w = plain(clientWidth, innerWidth) - innerWidth + from.w,
    h = plain(clientHeight, innerHeight) - innerHeight + from.h;
  return { ...refit(photo, blocks, from, w, h), w, h };
}

/** The layer over the page, not on it yet. */
function layer() {
  const host = document.createElement('div'),
    root = host.attachShadow({ mode: 'open' }),
    sheet = new CSSStyleSheet();
  sheet.replaceSync(renderer().cardCss + css);
  root.adoptedStyleSheets = [sheet];
  root.innerHTML = roomMarkup();
  host.id = 'site-card-stage';
  host.tabIndex = -1;
  host.setAttribute('role', 'dialog');
  host.setAttribute('aria-label', 'Website card');
  host.popover = 'manual';
  return { host, $: <T extends HTMLElement = HTMLElement>(id: string) => root.getElementById(id) as T };
}
/** What the view asks about; filled in when the page has been photographed. */
interface Shown {
  entry: Entry | null;
  /** What the card is drawn from. */
  drawn: Portrait;
  /** The page as it is now. */
  site: Portrait;
  made?: number;
  note: string;
  failed(): void;
  closed?(): void;
}
function viewOf(page: string, $: ReturnType<typeof layer>['$'], now: Shown): CardView {
  return renderer().createCardView({
    $,
    portrait: () => now.drawn,
    fresh: () => now.site,
    made: () => now.made,
    hub: page
      ? () => {
          const message: HubMessage = { kind: 'hub', page };
          chrome.runtime.sendMessage(message).catch(() => {});
        }
      : undefined,
    get: () => now.entry,
    set: (e, p) => {
      now.entry = e;
      now.drawn = p;
    },
    note: () => now.note,
    save: text => {
      if (!now.entry || !page) return;
      const message: SaveMessage = { kind: 'save', page, entry: now.entry, portrait: now.drawn };
      if (text !== undefined && text !== now.note) message.note = text;
      return chrome.runtime.sendMessage(message).then(
        ok => (ok === 'full' ? ('full' as const) : ok === true),
        () => false, // the extension was updated meanwhile
      );
    },
    landed(color) {
      if (!page) return; // nothing was stored
      const [r, g, b] = (color.match(/\d+/g) ?? []).map(v => Math.min(255, +v)),
        message: LandedMessage = { kind: 'landed', color: [r, g, b, 255] };
      chrome.runtime.sendMessage(message).catch(() => {});
    },
    changed() {},
    mode() {},
    failed: () => now.failed(),
    closed: () => now.closed?.(),
  });
}

/** Made while the page is being photographed, for the `open` that follows. */
let waiting:
  | (ReturnType<typeof layer> & { page: string; view: CardView; now: Shown; take(): void; drop(): void })
  | null = null;
function expect({ page, site, style = styleFor(site) }: ExpectData) {
  if (shut || waiting) return;
  const made = layer(),
    blank = {} as Portrait, // nobody looks at it before `open`
    now: Shown = { entry: null, drawn: blank, site: blank, note: '', failed: () => drop() };
  let view: CardView;
  try {
    view = viewOf(page, made.$, now);
  } catch {
    return; // `open` will find the same and say so
  }
  const take = () => {
      clearTimeout(late);
      removeEventListener('pagehide', drop);
      waiting = null;
    },
    drop = () => {
      if (waiting?.view !== view) return;
      take();
      view.dispose();
    },
    late = setTimeout(drop, 5000); // the photo was not taken
  addEventListener('pagehide', drop);
  waiting = { ...made, page, view, now, take, drop };
  void renderer().warm(style);
}

async function open({ shot, blocks, portrait, page, saved, note = '' }: OpenData) {
  if (!samePlace(location.href, portrait.url ?? '')) return waiting?.drop();
  portrait.url = publicAddress(location.href);
  shut?.();
  if (waiting?.page !== page) waiting?.drop();
  const ready = waiting;
  ready?.take();
  const { host, $ } = ready ?? layer(),
    before = document.activeElement as HTMLElement | null;
  let view: CardView | null = ready?.view ?? null,
    taken: Awaited<ReturnType<typeof develop>> | null = null,
    settle: ReturnType<typeof setTimeout> | undefined;
  // For the time when there is no card to put away.
  const esc = (e: KeyboardEvent) => {
    if (e.key === 'Escape') bye();
  };
  const bye = () => {
    if (shut !== bye) return;
    shut = null;
    leave = store = undefined;
    removeEventListener('resize', resized);
    clearTimeout(settle);
    removeEventListener('pagehide', bye);
    removeEventListener('keydown', esc, true);
    view?.dispose();
    taken?.photo.close();
    host.remove();
    before?.focus?.({ preventScroll: true });
  };
  // The bars of the browser may hide and come back while the card is open. The page under it moves with them, so the photo has to follow.
  const fitted = (prepared?: ReturnType<typeof prepare>) => {
    const room = $('room');
    const w = room.clientWidth,
      h = room.clientHeight;
    if (prepared && prepared.w === w && prepared.h === h) return prepared;
    return taken && refit(taken.photo, blocks, taken.from, w, h);
  };
  const resized = () => {
    if (!view) return; // it will start with the size there is by then
    view.stretch();
    clearTimeout(settle);
    settle = setTimeout(() => {
      const now = fitted();
      if (now) view?.reload(now.photo, now.blocks);
    }, 140);
  };
  // In a window of another size the page is laid out anew and differs from its photo, so one melts into the other.
  const closed = () => {
    if (shut !== bye) return;
    if (!taken || (innerWidth === taken.from.w && innerHeight === taken.from.h)) return bye();
    $('room').animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 160,
      easing: 'ease-out',
      fill: 'forwards',
    }).onfinish = bye;
  };
  shut = bye;
  store = () => (view?.fresh ? view.keep() : undefined);
  if (ready) ready.now.failed = bye;
  leave = () => (view && view.mode !== 'page' ? view.close() : bye());
  addEventListener('resize', resized);
  addEventListener('pagehide', bye);
  // What is typed in the menu must not reach the page's own shortcuts, and the page must not scroll behind the card.
  for (const t of ['keydown', 'keyup', 'keypress', 'input', 'click', 'pointerdown', 'mousedown', 'paste'])
    host.addEventListener(t, e => e.stopPropagation());
  host.addEventListener(
    'wheel',
    e => {
      if (!e.composedPath().some(n => (n as Element).id === 'controls')) e.preventDefault();
    },
    { passive: false },
  );
  try {
    const all = await develop(shot, portrait);
    if (shut !== bye) {
      all.photo.close();
      return;
    }
    taken = all;
    const prepared = prepare(all, blocks),
      site = readPixels(portrait, prepared.photo);
    const entry = renderer().mend(saved, saved?.portrait);
    document.documentElement.append(host);
    host.showPopover?.();
    host.focus({ preventScroll: true });
    const now: Shown = {
      entry,
      drawn: (entry && saved?.portrait) || site, // a stored card stays as it was, however the page has changed
      site,
      made: saved?.made,
      note,
      failed: bye,
      closed,
    };
    if (ready) Object.assign(ready.now, now);
    view ??= viewOf(page, $, now);
    const fit = fitted(prepared);
    if (fit) view.load(fit.photo, fit.blocks);
    view.open();
  } catch (e) {
    console.error(NAME, e);
    if (shut !== bye) return;
    $('stage').remove();
    $('tools').remove();
    $('note').hidden = false;
    if (!host.isConnected) document.documentElement.append(host);
    addEventListener('keydown', esc, true);
    $('room').onclick = bye;
  }
}

async function make({ shot, portrait }: OpenData): Promise<Made | undefined> {
  if (!samePlace(location.href, portrait.url ?? '')) return;
  portrait.url = publicAddress(location.href);
  const all = await develop(shot, portrait);
  try {
    const site = readPixels(portrait, prepare(all, []).photo);
    return { entry: { card: roll(site, 0), pins: [], v: 2 }, portrait: site };
  } finally {
    all.photo.close();
  }
}

/** Leaves the overlay ready in the page; nothing shows until `open`. */
export function install() {
  globalThis.__siteCard = {
    expect,
    open,
    make,
    keep: () => store?.(),
    get shown() {
      return !!shut;
    },
    close() {
      if (!leave) return false;
      leave();
      return true;
    },
  };
}
