// The small window where pages are opened one after another to make cards from them. Only what is drawn on the screen can be photographed,
// so the window has to stay in sight. The person sees it all the time and can close it.
import { readIcon } from '../bytes';
import type { Portrait } from '../engine/types';
import type { PageRead } from '../overlay/messages';
import { routeOf, samePlace } from '../store/address';

interface Visit {
  portrait: Portrait;
  /** The icon of the site as a data address, or ''. */
  icon: string;
}

const wanted = { origins: ['<all_urls>'] } satisfies chrome.permissions.Permissions,
  [WIDTH, HEIGHT] = [500, 390],
  ZOOM = 0.4, // a page 1250 px wide
  LONGEST = 20_000, // for one page, while the window is in sight
  LOCK = 'cards-from-sites';
const wait = (ms: number) => new Promise(done => setTimeout(done, ms));
/** Some questions to a tab are never answered: its page hangs or shows a message. */
async function within<T>(ms: number, job: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      job,
      new Promise<never>((_, fail) => {
        timer = setTimeout(() => fail(new Error('No answer')), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

declare global {
  /** This page was in the small window before the one that is being opened now. */
  var __siteCardSeen: boolean | undefined;
}
/** Runs in the page: waits until it looks finished and tells about it. Its own clock is used, the one of a collection in the background is slow. */
function settled() {
  const start = performance.now();
  let last = '',
    since = start;
  const tell = () => ({
    old: !!globalThis.__siteCardSeen,
    hidden: document.hidden,
    wide: innerWidth,
    status: (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.responseStatus,
    type: document.contentType,
    at: location.href,
    title: document.title,
    password: !!document.querySelector('input[type=password]'),
  });
  return new Promise<ReturnType<typeof tell>>(done => {
    const look = () => {
      const now = performance.now(),
        shown = [...document.images].filter(i => {
          const r = i.getBoundingClientRect();
          return r.width > 40 && r.height > 40 && r.top < innerHeight && r.bottom > 0;
        }),
        state = [document.body?.scrollHeight, document.getElementsByTagName('*').length, shown.length].join();
      if (state !== last) {
        last = state;
        since = now;
      }
      if (
        document.hidden ||
        globalThis.__siteCardSeen ||
        now - start > 3500 ||
        (now - start > 1200 && now - since > 500 && shown.every(i => i.complete))
      )
        done(tell());
      else setTimeout(look, 100);
    };
    look();
  });
}

const SIGN_IN = /(^|[/._-])(log-?in|sign-?in|auth|oauth2?|sso|accounts?)([/._?-]|$)/i,
  CHECK =
    /just a moment|attention required|checking your browser|verify(ing)? (that )?you are (a )?human|are you (a robot|human)|prove your humanity|access denied|security check/i;
type Told = Awaited<ReturnType<typeof settled>>;
/** The site showed something else in place of the page: an error, a check for robots, a request to sign in. */
export function refused(
  page: string,
  { status = 200, type, at, title, password }: Omit<Told, 'old' | 'hidden' | 'wide'>,
) {
  if (status >= 400 || !/html/.test(type) || CHECK.test(title)) return true;
  const from = new URL(page),
    to = new URL(at),
    moved = from.host !== to.host || from.pathname !== to.pathname || routeOf(page) !== routeOf(at),
    asks = (u: URL) => SIGN_IN.test(`${u.host}${u.pathname}/${routeOf(u.href).split('?')[0]}`);
  return moved && !asks(from) && (password || asks(to));
}

export function createStudio() {
  let own: { window: number; tab: number } | null = null,
    allowed = false, // the access is in use here, also while the window is still being opened
    left: () => void = () => {};

  const giveBack = () => {
    allowed = false;
    return chrome.permissions.remove(wanted).catch(() => false);
  };
  // The page of a collection may have crashed in the middle of the work.
  navigator.locks.request(LOCK, { ifAvailable: true }, async lock => {
    if (lock) await giveBack();
  });

  chrome.windows.onRemoved.addListener(id => {
    if (id !== own?.window) return;
    own = null;
    giveBack();
    left();
  });
  addEventListener('pagehide', () => {
    if (allowed) close();
  });

  /** Beside the collection if there is room, else over its right corner. */
  async function place() {
    const { left: x = 0, top: y = 0, width = 0 } = await chrome.windows.getCurrent(),
      { availWidth, availHeight } = screen,
      { availLeft = 0, availTop = 0 } = screen as Screen & { availLeft?: number; availTop?: number },
      before = x - availLeft,
      after = availLeft + availWidth - x - width;
    return {
      left: Math.round(before > after && before > 40 ? availLeft + 8 : availLeft + availWidth - WIDTH - 8),
      top: Math.round(Math.max(availTop, Math.min(y + 80, availTop + availHeight - HEIGHT))),
    };
  }
  async function start() {
    const w = await chrome.windows.create({
        url: 'about:blank',
        type: 'popup',
        focused: true, // else it would open behind a collection that takes the whole screen
        width: WIDTH,
        height: HEIGHT,
        ...(await place()),
      }),
      tab = w?.tabs?.[0]?.id;
    if (w?.id === undefined || tab === undefined) throw new Error('No window');
    own = { window: w.id, tab };
  }
  async function again() {
    const old = own;
    if (!old) return;
    await start();
    await chrome.windows.remove(old.window).catch(() => {});
  }
  async function close() {
    const old = own;
    own = null;
    if (old) chrome.windows.remove(old.window).catch(() => {});
    await giveBack();
  }
  const run = async <T>(tab: number, func: () => T | Promise<T>) => {
    const [r] = await within(8000, chrome.scripting.executeScript({ target: { tabId: tab }, func }));
    return r?.result as T | undefined;
  };

  async function look(page: string, covered: (yes: boolean) => void, icon: boolean): Promise<Visit | null> {
    if (!own) return null;
    const { tab, window } = own;
    let until = Date.now() + LONGEST,
      loaded = false,
      came = false,
      silent = 0;
    // The size goes back with every page that is opened.
    const zoom = async () => {
      await chrome.tabs.setZoomSettings(tab, { scope: 'per-tab' });
      await chrome.tabs.setZoom(tab, ZOOM);
    };
    const heard = (id: number, { status }: { status?: string }) => {
      if (id !== tab) return;
      if (status === 'loading') zoom().catch(() => {});
      if (status === 'complete') loaded = true;
    };
    /** Waits until the window can be seen again; that time does not count. A page that extensions are kept off never answers. */
    const back = async () => {
      const from = Date.now();
      covered(true);
      for (let deaf = 0; own?.tab === tab && deaf < 3; await wait(500)) {
        const hidden = await run(tab, () => document.hidden).catch(() => undefined);
        if (hidden === false) break;
        deaf = hidden ? 0 : deaf + 1;
      }
      covered(false);
      until += Date.now() - from;
    };
    // Another route of the site that is open would not load anything, so the window is emptied first.
    const there = async () => (await chrome.tabs.get(tab)).url ?? '';
    if (page.includes('#') && (await there()).split('#')[0] === page.split('#')[0]) {
      await chrome.tabs.update(tab, { url: 'about:blank' });
      for (let i = 0; i < 30 && (await there()) !== 'about:blank'; i++) await wait(100);
    }
    await run(tab, () => {
      globalThis.__siteCardSeen = true;
    }).catch(() => {}); // the first page of the window is empty
    chrome.tabs.onUpdated.addListener(heard);
    try {
      await chrome.tabs.update(tab, { url: page, muted: true });
      while (own?.tab === tab && Date.now() < until) {
        const over = loaded;
        let told: Told | undefined;
        try {
          told = await run(tab, settled);
        } catch (e) {
          const why = e instanceof Error ? e.message : '';
          if (why === 'No answer' && ++silent > 1) break;
          // The site was not found, or extensions are kept off it. Other errors come from a page that is just being left.
          if (over && /error page|cannot access|cannot be scripted/i.test(why)) return null;
        }
        if (!told || told.old) {
          await wait(300);
          continue;
        }
        came = true;
        if (told.hidden) {
          await back();
          continue;
        }
        if (told.wide < WIDTH * 2) {
          await zoom();
          await wait(200);
          continue;
        }
        if (refused(page, told)) {
          // A check for robots may let the page through by itself.
          if (CHECK.test(told.title) && until - Date.now() > LONGEST / 2) {
            await wait(1000);
            continue;
          }
          return null;
        }
        const made = await take(tab, window, told.at, icon).catch(() => null);
        if (made) return made;
        await wait(500);
      }
      if (own?.tab === tab && (silent || !came)) await again();
      return null;
    } finally {
      chrome.tabs.onUpdated.removeListener(heard);
    }
  }
  /** Chrome learns about the icon a little later than the page is there. */
  async function iconOf(tab: number) {
    for (let i = 0; i < 6; i++) {
      const { favIconUrl } = await chrome.tabs.get(tab);
      if (favIconUrl) return within(4000, readIcon(favIconUrl)).catch(() => '');
      await wait(300);
    }
    return '';
  }
  /** Nothing if the page is empty yet, has moved on or can't be photographed. */
  async function take(tab: number, window: number, at: string, icon: boolean): Promise<Visit | null> {
    const [read] = await within(8000, chrome.scripting.executeScript({ target: { tabId: tab }, files: ['quick.js'] })),
      portrait = (read?.result as PageRead | undefined)?.portrait;
    if (!portrait?.blocks.length) return null;
    const [shot, { readPixels }] = await Promise.all([
        within(5000, chrome.tabs.captureVisibleTab(window, { format: 'jpeg', quality: 92 })),
        import('../page/pixels'),
      ]),
      now = await chrome.tabs.get(tab);
    if (!samePlace(now.url ?? '', at)) return null;
    const photo = await createImageBitmap(await (await fetch(shot)).blob());
    try {
      return {
        portrait: readPixels(portrait, photo),
        icon: icon ? await iconOf(tab) : '',
      };
    } finally {
      photo.close();
    }
  }

  return {
    /** Chrome asks the person, so it has to be called straight from a press. */
    ask: () => chrome.permissions.request(wanted),
    /** `gone` hears that the person has closed the window. */
    async open(gone: () => void) {
      left = gone;
      allowed = true;
      await start();
    },
    /** Null if the page could not be opened. `covered` hears that the window is out of sight, and that it is back; `icon`: the icon of the site is needed too. */
    visit: (page: string, covered: (yes: boolean) => void, icon: boolean) =>
      look(page, covered, icon).catch(e => {
        console.warn(e);
        return null;
      }),
    show() {
      if (own) chrome.windows.update(own.window, { focused: true, state: 'normal' }).catch(() => {});
    },
    close,
  };
}
/** Runs `work` unless another page of the extension is at it already; false then. */
export const alone = (work: () => Promise<void>): Promise<boolean> =>
  navigator.locks.request(LOCK, { ifAvailable: true }, async lock => {
    if (lock) await work();
    return !!lock;
  });
