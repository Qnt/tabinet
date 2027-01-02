// Recently deleted: a sheet with the cards of the last 30 days, from which they come back or go for good.
import { make as el } from '../card/rows';
import { DAYS_KEPT, daysLeft, titleFor } from '../store/cards';
import markup from './deleted.html?raw';
import { count, type Hub, quoted, roomFor } from './hub';
import { SMALL } from './painter';
import { createSheet, flip, whenSeen } from './sheet';
import type { GoneCard, HubSource } from './source';

const left = (days: number) => (days < 2 ? 'Last day' : `${days} days left`);

export function createDeleted($: <T extends HTMLElement = HTMLElement>(id: string) => T, hub: Hub, source: HubSource) {
  document.body.insertAdjacentHTML('beforeend', markup);
  const sheet = createSheet(hub, $('bin'), close),
    [no, yes] = [$<HTMLButtonElement>('binno'), $<HTMLButtonElement>('binyes')],
    rows = new Map<GoneCard, HTMLButtonElement>(),
    picked = new Set<GoneCard>();
  let sure = false, // the question whether to delete for good is asked
    busy = false,
    emptying: ReturnType<typeof setTimeout> | undefined;

  /** Its stored picture, or its icon on the color of its page. */
  async function draw(c: GoneCard, canvas: HTMLCanvasElement) {
    const x = canvas.getContext('2d') as CanvasRenderingContext2D,
      picture = await source.small(c).catch(() => null);
    if (picture) {
      x.drawImage(picture as CanvasImageSource, 0, 0);
      if (picture instanceof ImageBitmap) picture.close();
      return;
    }
    x.fillStyle = c.portrait.bg;
    x.beginPath();
    x.roundRect(17, 20, 134, 160, 10);
    x.fill();
    const icon = await source.icon(c).catch(() => null);
    if (icon) x.drawImage(icon, 64, 80, 40, 40);
  }
  const seen = whenSeen($('gonecards'), '300px');
  function row(c: GoneCard) {
    const canvas = el('canvas', { width: SMALL[0], height: SMALL[1] }),
      b = el('button', { type: 'button', title: titleFor(c), onclick: () => toggle([c]) });
    b.setAttribute('role', 'checkbox');
    b.append(
      canvas,
      el('span', { className: 'name', textContent: titleFor(c) }),
      el('span', { className: 'many', textContent: left(daysLeft(c.deleted)) }),
      el('span', { className: 'tick' }),
    );
    rows.set(c, b);
    seen.add(b, () => void draw(c, canvas));
    const li = el('li');
    li.append(b);
    return li;
  }

  function toggle(list: GoneCard[]) {
    if (busy) return;
    flip(picked, list);
    sure = false;
    show();
  }
  function show(says = '') {
    const n = picked.size;
    for (const [c, b] of rows) b.setAttribute('aria-checked', String(picked.has(c)));
    $('bin').classList.toggle('empty', !rows.size);
    yes.classList.toggle('grave', sure);
    $('binwhy').textContent = rows.size
      ? `Cards stay here for ${DAYS_KEPT} days.`
      : `Nothing here. Cards you delete stay for ${DAYS_KEPT} days, so you can bring them back.`;
    $('binall').textContent = n && n === rows.size ? 'Select none' : 'Select all';
    $('binsays').textContent = sure ? 'This can’t be undone.' : says;
    no.textContent = sure ? 'Keep' : 'Delete forever';
    yes.textContent = sure ? `Delete ${count(n)} forever` : n ? `Restore ${count(n)}` : 'Choose cards';
    no.disabled = yes.disabled = busy || !n;
  }
  $('binall').onclick = () => toggle([...rows.keys()]);
  function fill(list: GoneCard[]) {
    picked.clear();
    rows.clear();
    seen.clear();
    sure = false;
    $('gonecards').replaceChildren(...list.map(row));
    show();
  }

  no.onclick = () => {
    sure = !sure;
    show();
  };
  yes.onclick = async () => {
    if (busy || !picked.size) return;
    const list = [...picked],
      forever = sure;
    busy = true;
    show();
    let says = '';
    try {
      says = await (forever ? erase(list) : restore(list));
    } catch (e) {
      console.error(e);
      says = forever ? 'Couldn’t delete the cards. Try again.' : 'Couldn’t restore the cards. Try again.';
    }
    busy = sure = false; // the question would take the place of the words
    show(says);
  };
  /** Both answer with what the sheet has to say. */
  async function erase(list: GoneCard[]) {
    await source.erase(list.map(c => c.page));
    for (const c of list) {
      rows.get(c)?.parentElement?.remove();
      rows.delete(c);
    }
    picked.clear();
    $('binclose').focus({ preventScroll: true });
    return '';
  }
  async function restore(list: GoneCard[]) {
    const back = await source.restore(list.map(c => c.page));
    if (typeof back === 'number')
      return back ? `${roomFor(back)}. Choose fewer.` : 'Your collection is full. Delete some cards to restore these.';
    shut($('cards'));
    if (!(await hub.reread({ stay: true }))) return '';
    if (!back.length) {
      hub.tell('These cards were restored or deleted elsewhere');
      return '';
    }
    const cards = list.filter(c => back.includes(c.page));
    hub.say(`${cards.length === 1 ? quoted(cards[0]) : count(cards.length)} restored`);
    hub.showCards(back);
    return '';
  }

  function shut(to?: HTMLElement) {
    sheet.shut(to);
    // The pictures of hundreds of cards are not kept for a sheet that is closed. By then it can't be seen.
    clearTimeout(emptying);
    emptying = setTimeout(() => $('bin').hidden && fill([]), 1000);
  }

  function close() {
    if (busy) return;
    if (!sure) return shut();
    sure = false;
    show();
  }
  $('binclose').onclick = () => {
    sure = false;
    close();
  };
  $('deleted').onclick = async () => {
    try {
      fill(await source.deleted());
      sheet.open($('more'), $('binclose'));
      $('gonecards').scrollTop = 0;
    } catch (e) {
      console.error(e);
      hub.shut();
      hub.tell('Couldn’t read the deleted cards. Try again');
    }
  };
}
