// The window under the icon: make a card and watch it, or go to the collection.
// The work is done in the background, because this window is gone as soon as the person clicks anywhere else.
import type { HubMessage, PopupMessage } from '../../overlay/messages';
import { MAKE } from '../../shortcuts';
import { pageKey } from '../../store/address';
import { getCard } from '../../store/cards';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T,
  make = $<HTMLButtonElement>('make'),
  label = make.querySelector('span') as HTMLElement,
  keys = make.querySelector('kbd') as HTMLElement;

$('hub').onclick = async () => {
  const message: HubMessage = { kind: 'hub', page: '' };
  await chrome.runtime.sendMessage(message);
  close();
};

/** Whether a card is open on the page. Nothing: the browser keeps extensions off it, and there is no other way to find out. */
const look = async (tab: number) => {
  try {
    const [r] = await chrome.scripting.executeScript({
      target: { tabId: tab },
      injectImmediately: true,
      func: () => !!globalThis.__siteCard?.shown,
    });
    return !!r.result;
  } catch {
    return;
  }
};

const [tab] = await chrome.tabs.query({ active: true, currentWindow: true }),
  id = tab?.id,
  address = tab?.url ?? '',
  looked = id !== undefined && /^https?:/.test(address) ? look(id) : Promise.resolve(undefined);

// Answers at once, even while the words on it are still being found out.
make.onclick = async () => {
  if (id === undefined || (await looked) === undefined) return;
  const message: PopupMessage = { kind: 'make', tab: id };
  await chrome.runtime.sendMessage(message);
  close();
};

// The person may have chosen other keys, or none.
const commands = await chrome.commands.getAll().catch(() => []);
keys.textContent = commands.find(c => c.name === MAKE)?.shortcut ?? '';
keys.hidden = !keys.textContent;

const open = await looked;
if (open === undefined) {
  make.hidden = true;
  $('note').textContent = 'This page can’t be made into a card.';
  $('note').hidden = false;
} else if (open) label.textContent = 'Close card';
else {
  const page = pageKey(address),
    card = page ? await getCard(page).catch(() => undefined) : undefined;
  if (card && !card.early) label.textContent = 'Show card';
}
