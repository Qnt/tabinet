// Nothing runs on any page before a press in the window under the icon or a shortcut. Then the layout is read, the tab photographed and the card shown over it or just kept.

import { readIcon } from '../bytes';
import type { Portrait } from '../engine/types';
import { titled } from '../hub/borrow';
import type {
  ExpectData,
  HubMessage,
  LandedMessage,
  Made,
  OpenData,
  PageRead,
  PopupMessage,
  SaveMessage,
} from '../overlay/messages';
import { MAKE, SAVE } from '../shortcuts';
import { pageKey, samePlace } from '../store/address';
import { getCard, noteOf, putCard } from '../store/cards';
import { startCloud } from '../store/cloud';
import { FULL } from '../store/limits';

export default defineBackground(() => {
  if (import.meta.env.CHROME) startCloud();
  chrome.runtime.onInstalled.addListener(() => {
    chrome.contextMenus.create({ id: 'hub', title: 'Open collection', contexts: ['action'] }, () => {
      void chrome.runtime.lastError; // it is there since an earlier version
    });
  });
  // The browser may have crashed while cards were made from their sites, see studio.ts.
  chrome.runtime.onStartup.addListener(() => {
    chrome.permissions.remove({ origins: ['<all_urls>'] }).catch(() => {});
  });
  chrome.contextMenus.onClicked.addListener(() => hub());
  chrome.commands.onCommand.addListener(async (command, tab) => {
    const at = tab ?? (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0];
    if (at?.id === undefined || busy.has(at.id)) return; // a key pressed twice asks once
    busy.add(at.id);
    try {
      if (command === MAKE) await show(at.id);
      if (command === SAVE) await keepAloud(at.id);
    } finally {
      busy.delete(at.id);
    }
  });
  chrome.runtime.onMessage.addListener(
    (message: SaveMessage | HubMessage | LandedMessage | PopupMessage, sender, answer) => {
      if (sender.id !== chrome.runtime.id) return;
      if (message?.kind === 'hub') hub(message.page).catch(e => console.warn(e));
      if (message?.kind === 'landed') caught(message.color, sender.tab?.id);
      if (message?.kind === 'make') show(message.tab);
      if (message?.kind !== 'save') return;
      store(message, sender.tab).then(
        () => answer(true),
        e => {
          if (e instanceof Error && e.message === FULL) return answer('full');
          console.warn(e);
          answer(false);
        },
      );
      return true; // the answer comes later
    },
  );
});

/** Tabs in which a shortcut is being answered. */
const busy = new Set<number>();

type Color = string | LandedMessage['color'];
const GREY = '#5b5b5b',
  TITLE = 'Make a card from this site',
  /** The last answer of the icon in every tab. */
  said = new Map<number, number>();
/** The icon answers in this tab: a few letters over it and words for the pointer. `time`: it goes by itself after so many milliseconds. */
async function say(tabId: number, text: string, { title = TITLE, color = GREY as Color, time = 0 } = {}) {
  const me = (said.get(tabId) ?? 0) + 1;
  said.set(tabId, me);
  try {
    // The browser picks black or white for the text itself.
    await chrome.action.setBadgeBackgroundColor({ tabId, color });
    await Promise.all([chrome.action.setBadgeText({ tabId, text }), chrome.action.setTitle({ tabId, title })]);
    if (!time) return;
    await new Promise(done => setTimeout(done, time));
    if (said.get(tabId) !== me) return; // it has said something else since
    said.delete(tabId);
    await Promise.all([
      chrome.action.setBadgeText({ tabId, text: '' }),
      chrome.action.setTitle({ tabId, title: TITLE }),
    ]);
  } catch (e) {
    console.warn(e); // the tab was closed
  }
}
/** A card has come to the collection: "+1" for a moment, in the color of the card. */
function caught(color: Color, tabId: number | undefined) {
  if (tabId !== undefined) say(tabId, '+1', { color, time: 1200 });
}

/** The collection in a tab, the one that is open already if there is one; `page` is the card to show there. */
async function hub(page = '') {
  const url = chrome.runtime.getURL('hub.html') + (page && `#${encodeURIComponent(page)}`),
    [there] = (await chrome.runtime.getContexts?.({ contextTypes: ['TAB'] })) ?? [];
  if (!there || there.tabId < 0) return void (await chrome.tabs.create({ url }));
  // With only a new part after # the page is not loaded again.
  await chrome.tabs.update(there.tabId, page ? { active: true, url } : { active: true });
  await chrome.windows.update(there.windowId, { focused: true });
}

/** Reads the page and photographs it. The overlay is on the page afterwards. */
async function gather(
  tab: chrome.tabs.Tab,
  target: chrome.scripting.InjectionTarget,
  quick = false,
): Promise<OpenData> {
  const [read] = await chrome.scripting.executeScript({ target, files: [quick ? 'quick.js' : 'reader.js'] }),
    { blocks, portrait, loaded, rendered } = read.result as PageRead;
  const page = pageKey(tab.url ?? '');
  if (!read.documentId || !tab.active || !samePlace(portrait.url ?? '', tab.url ?? '')) throw Error('Page changed');
  target.documentIds = [read.documentId];
  const files = [];
  if (!quick && !rendered) files.push('art.js');
  if (!loaded) files.push('overlay.js');
  // Without the collection the card can still be made, it just won't be kept.
  const known = !quick && page ? getCard(page).catch(e => void console.warn(e)) : undefined,
    installed = files.length ? chrome.scripting.executeScript({ target, files }) : undefined;
  // The material does not depend on the photo, so it is compiled while the photo is taken.
  if (!quick)
    Promise.all([known, installed])
      .then(([was]) => {
        const data: ExpectData = { page, site: { host: portrait.host, path: portrait.path } };
        if (was && !was.early) data.style = was.card.style;
        return chrome.scripting.executeScript({ target, func: d => globalThis.__siteCard?.expect(d), args: [data] });
      })
      .catch(() => {}); // `open` does without it
  const [shot, saved] = await Promise.all([
    chrome.tabs.captureVisibleTab(tab.windowId, { format: 'jpeg', quality: 92 }),
    known,
    installed,
  ]);
  const current = await chrome.tabs.get(target.tabId);
  if (!current.active || current.windowId !== tab.windowId || current.url !== tab.url) throw Error('Page changed');
  return { shot, blocks, portrait, page, saved: saved && !saved.early ? saved : null, note: saved?.note };
}

/** Shows the card over the page; when it is there already, puts the page back. */
async function show(id: number) {
  const target = { tabId: id };
  try {
    const [open] = await chrome.scripting.executeScript({ target, func: () => globalThis.__siteCard?.close() });
    if (open.result) return;
    const tab = await chrome.tabs.get(id);
    if (!/^https?:/.test(tab.url ?? '')) throw new Error('not a web page');
    const data = await gather(tab, target);
    await chrome.scripting.executeScript({
      target,
      func: d => globalThis.__siteCard?.open(d),
      args: [data],
    });
    say(id, '');
  } catch (e) {
    console.warn(e);
    say(id, 'no', { title: 'Can’t make a card here: the browser keeps extensions off this page' });
  }
}

/** Save page: nothing is shown over the page, so the icon tells how it went. */
async function keepAloud(id: number) {
  try {
    const color = await keep(id);
    if (color === 'known') say(id, '✓', { title: 'In your collection', time: 1200 });
    else if (color !== 'flies') caught(color, id);
  } catch (e) {
    console.warn(e);
    if (e instanceof Error && e.message === FULL) return void say(id, 'full', { title: FULL, time: 4500 });
    // Chrome says so of the pages it keeps extensions off.
    const never = /not a web page|cannot access|cannot be scripted/i.test(e instanceof Error ? e.message : '');
    say(id, 'no', { title: never ? 'This page can’t be made into a card' : 'The page wasn’t saved. Try again' });
  }
}

/** Keeps a card of the page without showing it, and gives its color. 'known': a card that is there already stays as it is, unless its look was made up. 'flies': the card on the screen was kept and tells about itself. */
async function keep(id: number): Promise<string> {
  const target = { tabId: id },
    tab = await chrome.tabs.get(id),
    page = pageKey(tab.url ?? '');
  if (!page) throw new Error('not a web page');
  const was = await getCard(page);
  if (was && !was.early) return 'known';
  // A new card is on the screen: it is the one to keep, not another of the same page.
  const [open] = await chrome.scripting.executeScript({ target, func: () => globalThis.__siteCard?.keep() });
  if (open.result) return 'flies';
  if (open.result === false) throw new Error('not stored');
  const data = await gather(tab, target, true);
  const [made] = await chrome.scripting.executeScript({
    target,
    func: d => globalThis.__siteCard?.make(d),
    args: [data],
  });
  if (!made.result) throw new Error('no card');
  const { entry, portrait } = made.result as Made;
  if (!(await save({ kind: 'save', page, entry, portrait }, true))) return 'known';
  addIcon(page, tab).catch(e => console.warn(e));
  return entry.card.colors.a;
}

/** The person waits for this one, so the icon of the site comes after the answer. */
async function store(message: SaveMessage, tab: chrome.tabs.Tab | undefined) {
  if (await save(message)) addIcon(message.page, tab).catch(e => console.warn(e));
}

/** True if the page had no card before, or one with a made-up look. */
async function save({ page, entry, portrait, note }: SaveMessage, onlyNew = false): Promise<boolean> {
  const now = Date.now(),
    title = (p: Portrait) => p.title || p.name;
  let fresh = false;
  await putCard(page, was => {
    if (onlyNew && was && !was.early) return;
    fresh = !was || !!was.early;
    const written = note === undefined ? null : noteOf(was ?? {}, note);
    return was
      ? {
          ...was,
          ...entry,
          portrait,
          // A new card is drawn from the page as it is now; a title that a person has changed stays.
          title: was.early ? titled(was, portrait) : was.title === title(was.portrait) ? title(portrait) : was.title,
          changed: now,
          early: undefined,
          ...written,
        }
      : {
          ...entry,
          page,
          site: portrait.host,
          title: title(portrait),
          made: now,
          changed: now,
          icon: '',
          groups: [],
          portrait,
          ...written,
        };
  });
  return fresh;
}

async function addIcon(page: string, tab: chrome.tabs.Tab | undefined) {
  const icon = await readIcon(tab?.favIconUrl);
  if (icon) await putCard(page, was => was && { ...was, icon });
}
