// Run the demo and exercise IndexedDB in an isolated browser context without the extension.
import assert from 'node:assert/strict';
import type { SaveMessage } from '../../src/overlay/messages';
import { openDemo } from './demo.ts';

const errors: string[] = [];
const { page, server, hub, close } = await openDemo({ reducedMotion: 'reduce' }, async page => {
  await page.addInitScript(() => {
    const clips: Blob[] = [];
    Object.assign(window, { clips, refuseCopy: false, writes: 0 });
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        write: async (items: ClipboardItem[]) => {
          (window as unknown as { writes: number }).writes++;
          if ((window as unknown as { refuseCopy: boolean }).refuseCopy)
            throw new DOMException('Not allowed', 'NotAllowedError');
          const blob = await items[0]?.getType('image/png');
          if (blob) clips.push(blob);
        },
      },
    });
  });
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errors.push(m.text());
  });
});
try {
  assert.equal(await hub(h => h.state.items.length), 50);
  // More cards than sharp texture slots. The bottom of the pack is drawn
  // first, but a jump near the top should fetch the cards at that position.
  await hub(async h => {
    const { items, groups } = h.state;
    for (const c of items) c.card.groups = [groups[0].id];
    await h.read({ given: { cards: items.map(c => c.card), groups: groups.slice(0, 1) } });
    h.state.enter(h.state.spots[0].pack);
  });
  const settled = () => page.waitForFunction('!window.hub.state.running && !window.hub.state.loading.size');
  await settled();
  await hub(h => {
    const { limit, opened } = h.state;
    document.getElementById('cards')!.dispatchEvent(new WheelEvent('wheel', { deltaY: limit[opened!] / 4 }));
  });
  await settled();
  assert.ok(
    await hub(h => {
      const { items, X, scroll, opened } = h.state,
        visible = items.filter(c => X[c.at + 1] > 0 && X[c.at + 1] < innerHeight);
      return scroll[opened!] > 0 && visible.length && visible.every(c => c.sharp >= 0);
    }),
    'the visible cards in a long pack get sharp pictures',
  );
  await hub(h => h.go('all'));
  await settled();
  assert.ok(
    await hub(h => {
      document.getElementById('cards')!.dispatchEvent(new PointerEvent('pointermove', { isPrimary: true, clientX: 2 }));
      return !h.state.running;
    }),
    'moving over an empty margin does not request a frame',
  );
  await page.getByText('500', { exact: true }).evaluate(b => (b as HTMLElement).click());
  await page.waitForFunction('window.hub.state.items.length === 500');
  await hub(h => h.state.glide(-2400));
  await page.mouse.move(400, 300);
  await page.mouse.wheel(0, 4800);
  await page.waitForFunction('!window.hub.state.running && !window.hub.state.loading.size');
  assert.ok(await hub(h => h.state.scroll.all > 0));
  await hub(h => h.go('site'));
  await page.waitForFunction('!window.hub.state.running');
  assert.ok(await hub(h => h.state.spots.length > 0));
  // A new size clears a canvas, so it has to be drawn again before the browser shows it.
  const blank = async (id: string) => {
    await page.evaluate(id => {
      const c = document.getElementById(id) as HTMLCanvasElement,
        gl = c.getContext('webgl2') as WebGL2RenderingContext,
        sizes: boolean[] = [];
      let first = true;
      Object.assign(window, { sizes, watching: false });
      // Called after everything else in the frame, right before it is shown.
      new ResizeObserver(() => {
        if (first) {
          first = false;
          Object.assign(window, { watching: true });
          return;
        }
        const all = new Uint8Array(c.width * c.height * 4);
        gl.readPixels(0, 0, c.width, c.height, gl.RGBA, gl.UNSIGNED_BYTE, all);
        sizes.push(all.some((v, i) => i % 4 < 3 && v > 0));
      }).observe(c);
    }, id);
    await page.waitForFunction('window.watching');
    for (const [i, w] of [1200, 1130, 1060, 900, 1000, 1240].entries()) {
      await page.setViewportSize({ width: w, height: 600 + (w % 70) });
      await page.waitForFunction(`window.sizes.length > ${i}`);
    }
    const drawn = (await page.evaluate('window.sizes')) as boolean[];
    assert.ok(!drawn.includes(false), `${id} is never shown empty: ${drawn}`);
  };
  await blank('cards');
  await hub(h => h.state.show(h.state.items.find(c => c.on && !c.under)!));
  await page.waitForSelector('#room.live');
  await page.waitForFunction('!window.hub.state.running');
  await blank('stage');
  // The back of an open card: write a note, turn back, close, find it by the note and open it again.
  const turn = page.locator('#turn'),
    why = page.locator('#why');
  // The switch in the bar turns the card, a press on the card itself does not.
  const flip = () => turn.click(),
    press = async () => {
      const { width, height } = page.viewportSize() as { width: number; height: number };
      await page.mouse.click(width / 2, height * 0.45);
      await page.waitForTimeout(300);
    };
  assert.equal(await turn.getAttribute('aria-label'), 'Front Back, turn over');
  // The way to the page: the arrow, the icon and the site in the bar, or Enter.
  const visit = page.locator('#visit'),
    address = await hub(h => h.state.open!.card.page),
    opens = async (press: () => Promise<unknown>) => {
      const [tab] = await Promise.all([page.waitForEvent('popup'), press()]);
      await tab.close();
    };
  assert.equal(await visit.getAttribute('href'), address);
  for (const way of [visit, page.locator('#plate .icon'), page.locator('#plate .site')]) await opens(() => way.click());
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await opens(() => page.keyboard.press('Enter'));
  // The title is written over in its own place; without words it is the page's again.
  const title = page.locator('#rename'),
    retitle = page.locator('#retitle'),
    own = (await title.textContent()) as string,
    tops = () => page.evaluate(() => document.getElementById('visit')?.getBoundingClientRect().top),
    top0 = await tops();
  await title.click();
  assert.equal(await retitle.inputValue(), own);
  assert.equal(await tops(), top0, 'nothing under it moves');
  await page.keyboard.type('Quokka  days');
  assert.equal(await page.locator('#q').inputValue(), '', 'the search does not hear it');
  await page.keyboard.press('Enter');
  assert.equal(await title.textContent(), 'Quokka days');
  assert.ok(await hub(h => !!h.state.open));
  await title.click();
  await page.keyboard.type('Not this');
  await page.keyboard.press('Escape');
  assert.equal(await title.textContent(), 'Quokka days');
  assert.ok(await hub(h => !!h.state.open), 'Escape leaves only the title');
  // The press beside the field only ends the writing.
  await title.click();
  await page.keyboard.type('Quokka nights');
  await page.mouse.click(8, 300);
  assert.equal(await title.textContent(), 'Quokka nights');
  assert.ok(await hub(h => !!h.state.open));
  assert.equal(await page.locator('#back-side').isVisible(), false);
  // The switch right under the field turns the card with the same press.
  await title.click();
  await page.keyboard.type('Quokka mornings');
  await flip();
  assert.equal(await title.textContent(), 'Quokka mornings');
  await page.waitForSelector('#back-side:not([hidden])');
  await flip();
  await page.waitForSelector('#back-side', { state: 'hidden' });
  // From the keyboard the title keeps the focus; put away in the middle, it is stored.
  await title.focus();
  await page.keyboard.press('Enter');
  await retitle.fill('Quokka');
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'rename');
  await page.keyboard.press('Enter');
  await retitle.fill('Quokka island');
  await hub(h => h.state.hide());
  await page.waitForFunction('!window.hub.state.open && !window.hub.state.running');
  await page.locator('#q').fill('quokka');
  await page.waitForFunction('document.getElementById("found")?.textContent === "1"');
  await page.waitForFunction('!window.hub.state.running');
  assert.match((await page.locator('#names').textContent()) ?? '', /^Quokka island, /);
  const [named] = await hub(h => h.state.items.filter(c => c.on).map(c => [h.state.X[c.at], h.state.X[c.at + 1]]));
  await page.mouse.move(named[0], named[1]);
  await page.locator('#title').waitFor({ state: 'visible' });
  assert.equal(await page.locator('#titlename').textContent(), 'Quokka island');
  await page.mouse.click(named[0], named[1]);
  await page.waitForSelector('#room.live');
  await page.waitForFunction('!window.hub.state.running');
  await title.click();
  await retitle.fill('');
  await page.keyboard.press('Enter');
  assert.equal(await title.textContent(), own);
  await page.locator('#q').evaluate(q => {
    (q as HTMLInputElement).value = '';
    q.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  // Both sides are drawn on the stage, so its picture is another one when the card is turned.
  const shot = () =>
      page.locator('#stage').screenshot({ style: '#back-side, #about, #tools { visibility: hidden !important }' }),
    front = await shot();
  await press();
  assert.equal(await page.locator('#back-side').isVisible(), false, 'a press on the front');
  await flip();
  await page.waitForSelector('#back-side:not([hidden])');
  assert.equal(await turn.getAttribute('aria-label'), 'Front Back, turn back');
  await press();
  assert.ok(await page.locator('#back-side').isVisible(), 'a press on the back');
  assert.ok(!front.equals(await shot()), 'the back is drawn');
  // Space does the same, and after a press on the switch Enter still leaves for the page.
  await flip();
  await page.waitForSelector('#back-side', { state: 'hidden' });
  await opens(() => page.keyboard.press('Enter'));
  await page.keyboard.press('Space');
  await page.waitForSelector('#back-side:not([hidden])');
  const kept = await hub(h => h.state.items.length);
  await why.focus();
  await page.keyboard.type('Тихая страница');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Delete');
  await page.keyboard.type('а');
  assert.equal(await why.inputValue(), 'Тихая страница');
  assert.equal(await page.locator('#q').inputValue(), '');
  assert.equal(await hub(h => h.state.items.length), kept);
  await flip();
  await page.waitForSelector('#back-side', { state: 'hidden' });
  assert.equal(await turn.getAttribute('aria-label'), 'Front Back, turn over');
  // A selection may end beside the card, and Enter may belong to the keyboard's own list.
  await flip();
  await why.focus();
  await page.evaluate(() => {
    const field = document.getElementById('why') as HTMLTextAreaElement;
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true }));
  });
  assert.equal(await hub(h => h.state.items.length), kept);
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'why');
  const field = await why.boundingBox();
  assert.ok(field);
  await page.mouse.move(field.x + 40, field.y + 8);
  await page.mouse.down();
  await page.mouse.move(8, field.y + 8, { steps: 3 });
  await page.mouse.up();
  assert.ok(await hub(h => !!h.state.open), 'the card stays open');
  // The longest note leaves the address and the date where they are.
  await why.fill('Широкоформатная фотография '.repeat(8).slice(0, 200));
  const inside = () =>
    page.evaluate(() => {
      const box = (id: string) => (document.getElementById(id) as HTMLElement).getBoundingClientRect();
      return box('why').bottom < box('back-foot').top && box('back-foot').bottom < box('back-card').bottom;
    });
  assert.ok(await inside(), 'a long note fits');
  await page.keyboard.press('Escape');
  assert.equal(await why.inputValue(), 'Тихая страница');
  assert.ok(await hub(h => !!h.state.open), 'Escape leaves only the note');
  await flip();
  // With motion: turned over and back again halfway, nothing is left of it.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await flip();
  await page.waitForTimeout(120);
  await flip();
  await page.waitForFunction("!document.getElementById('room').classList.contains('back-up')");
  await page.waitForTimeout(500);
  assert.equal(await page.locator('#back-side').isVisible(), false);
  await flip();
  await page.waitForSelector('#back-side:not([hidden])');
  await page.waitForFunction("!document.getElementById('back-card').style.transform");
  await flip();
  await page.waitForSelector('#back-side', { state: 'hidden' });
  await page.waitForTimeout(500);
  // Another size of the window in the first half of a turn: what is written never lies over the front.
  const size = page.viewportSize() as { width: number; height: number };
  await turn.dispatchEvent('pointerdown');
  await page.waitForTimeout(1500);
  await turn.dispatchEvent('click', { detail: 1 });
  await page.waitForTimeout(60);
  await page.setViewportSize({ width: size.width + 5, height: size.height + 5 });
  await page.waitForSelector('#back-side:not([hidden])');
  await page.waitForTimeout(1500);
  const turned = await shot();
  await flip();
  await page.waitForSelector('#back-side', { state: 'hidden' });
  await page.waitForTimeout(700);
  assert.ok(!turned.equals(await shot()), 'the back is up after a resize');
  await page.setViewportSize(size);
  // The design changes while its back is being made: the card ends on one side or the other, and the button says which.
  await page.evaluate(() => {
    document.getElementById('roll')?.click();
    document.getElementById('turn')?.dispatchEvent(new PointerEvent('pointerdown'));
    document.getElementById('back')?.click();
    document.getElementById('turn')?.dispatchEvent(new MouseEvent('click', { detail: 1, bubbles: true }));
  });
  await page.waitForFunction(() => {
    const label = document.getElementById('turn')?.getAttribute('aria-label');
    return label === (document.getElementById('back-side')?.hidden ? 'Front Back, turn over' : 'Front Back, turn back');
  });
  await page.waitForTimeout(500);
  if (await page.locator('#back-side').isVisible()) await flip();
  await page.waitForSelector('#back-side', { state: 'hidden' });
  // Edit pressed just after the switch: the design is changed on the front.
  await flip();
  await page.waitForTimeout(60);
  await page.evaluate(() => document.getElementById('tune')?.click());
  await page.waitForTimeout(1500);
  assert.equal(await page.locator('#back-side').isVisible(), false, 'the front in the menu');
  assert.equal(await turn.getAttribute('aria-label'), 'Front Back, turn over');
  await page.keyboard.press('Escape');
  // A note from a computer whose clock is ahead can still be changed.
  const ahead = await hub(h => {
    const card = h.state.open!.card;
    card.noted = Date.now() + 864e5;
    return card.noted;
  });
  await flip();
  await page.waitForSelector('#back-side:not([hidden])');
  await why.fill('Тихая страница.');
  await page.keyboard.press('Enter');
  assert.ok((await hub(h => h.state.open!.card.noted!)) > ahead, 'the later note wins');
  await why.fill('Тихая страница');
  await page.keyboard.press('Enter');
  // Edit is there on the back too, and brings the front up.
  // In the menu Enter does not leave for the page, which is out of sight.
  await page.locator('#acts').click();
  await page.locator('#tune').click();
  await page.waitForSelector('#back-side', { state: 'hidden' });
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  let left = false;
  page.once('popup', () => {
    left = true;
  });
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  assert.ok(!left, 'Enter in the menu');
  await page.keyboard.press('Escape');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // Copy picture: a PNG of the open card, one at a time, and what is told when it fails.
  await page.locator('#copy').click();
  await page.waitForFunction(() => document.getElementById('copy')?.dataset.tip === 'Picture copied');
  const first = await page.evaluate(async () => {
    const clips = (window as unknown as { clips: Blob[] }).clips,
      blob = clips.at(-1);
    if (!blob) return null;
    const bmp = await createImageBitmap(blob),
      c = document.createElement('canvas');
    c.width = bmp.width;
    c.height = bmp.height;
    const x = c.getContext('2d')!,
      W = bmp.width,
      H = bmp.height;
    x.drawImage(bmp, 0, 0);
    const data = x.getImageData(0, 0, W, H).data;
    let border = 0;
    for (let px = 0; px < W; px++) border = Math.max(border, data[px * 4 + 3], data[((H - 1) * W + px) * 4 + 3]);
    for (let py = 0; py < H; py++) border = Math.max(border, data[py * W * 4 + 3], data[(py * W + W - 1) * 4 + 3]);
    const at = (px: number, py: number) => Array.from(data.subarray((py * W + px) * 4, (py * W + px + 1) * 4)),
      out = {
        type: blob.type,
        size: blob.size,
        w: W,
        h: H,
        border,
        corners: [at(0, 0), at(W - 1, 0), at(0, H - 1), at(W - 1, H - 1)],
        edge: at(0, Math.round(H / 2)),
        middle: at(Math.round(W / 2), Math.round(H / 2)),
      };
    bmp.close();
    c.width = c.height = 0;
    return out;
  });
  assert.ok(first);
  assert.equal(first.type, 'image/png');
  assert.ok(first.size > 10000);
  assert.ok(Math.abs(first.h - 1200) <= 2, `height ${first.h}`);
  assert.ok(Math.abs(first.w - 1008) <= 2, `width ${first.w}`);
  assert.equal(first.border, 0);
  for (const corner of first.corners) assert.equal(corner[3], 0);
  assert.equal(first.edge[3], 0);
  assert.equal(first.middle[3], 255);
  const before = await page.evaluate(() => (window as unknown as { clips: Blob[] }).clips.length);
  await page.evaluate(() => {
    const b = document.getElementById('copy') as HTMLButtonElement;
    const w = window as unknown as { writes: number };
    w.writes = 0;
    b.click();
    b.click();
    if (w.writes !== 1) throw Error('A second press started a second picture');
  });
  await page.waitForFunction(n => (window as unknown as { clips: Blob[] }).clips.length > n, before);
  assert.equal(await page.evaluate(() => (window as unknown as { clips: Blob[] }).clips.length), before + 1);
  await page.evaluate(() => {
    (window as unknown as { refuseCopy: boolean }).refuseCopy = true;
    (document.getElementById('copy') as HTMLButtonElement).click();
  });
  await page.waitForFunction(() => document.getElementById('toast')?.textContent === 'Couldn’t copy the picture');
  // What has worked is not told; the deleted card comes back from "Recently deleted".
  await page.evaluate(() => {
    (window as unknown as { refuseCopy: boolean }).refuseCopy = false;
    (document.getElementById('remove') as HTMLButtonElement).click();
  });
  await page.waitForFunction('!window.hub.state.open && !window.hub.state.running');
  await page.locator('#toast').waitFor({ state: 'hidden' });
  assert.equal(await hub(h => h.state.items.length), kept - 1);
  await page.click('#more');
  await page.click('#deleted');
  await page.locator('#gonecards button').first().click();
  await page.click('#binyes');
  await page.waitForFunction(n => window.hub.state.items.length === n, kept);
  await page.waitForFunction('!window.hub.state.running');

  // The name under the pointer: shown after a rest, gone on leaving, at once for the keyboard, hidden by drag and open.
  await hub(h => {
    h.state.scroll.all = 0;
    h.go('all');
    // Packs occupy their own rows. Put the first loose card in view for the pointer and keyboard.
    const first = h.state.items.find(c => c.on && !c.pack && !c.under);
    if (first) {
      h.state.scroll.all = Math.max(0, Math.min(h.state.limit.all, h.state.B[first.at + 1] - innerHeight / 3));
      h.go('all');
    }
  });
  await page.waitForFunction('!window.hub.state.running');
  const label = page.locator('#title');
  const freeCard = () =>
    hub(h => {
      const c = h.state.items.find(
        c =>
          c.on &&
          !c.pack &&
          !c.under &&
          h.state.X[c.at + 4] > 0.5 &&
          h.state.X[c.at + 1] > 60 &&
          h.state.X[c.at + 1] < innerHeight - 160,
      );
      if (!c) throw Error('No card for the title check');
      return { x: h.state.X[c.at], y: h.state.X[c.at + 1], title: c.card.title, home: c.card.home };
    });
  const target = await freeCard();
  await page.mouse.move(target.x, target.y);
  await label.waitFor({ state: 'visible', timeout: 3000 });
  assert.equal(await page.locator('#titlename').textContent(), target.title);
  assert.equal(await page.locator('#titlesite').textContent(), target.home === target.title ? '' : target.home);
  await page.mouse.move(5, 5);
  await label.waitFor({ state: 'hidden' });
  await page.mouse.click(5, 5);
  const keyed: { title: string; pack: boolean; shown: boolean; label: string }[] = [];
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('ArrowRight');
    const now = await hub(h => {
      const c = h.state.hover;
      return {
        title: c?.card.title ?? '',
        pack: !!c?.pack,
        shown: !document.getElementById('title')!.hidden,
        label: document.getElementById('titlename')!.textContent ?? '',
      };
    });
    keyed.push(now);
    if (now.title && !now.pack) break;
  }
  const chosen = keyed.find(c => c.title && !c.pack);
  assert.ok(chosen, 'arrow keys reach a card');
  assert.ok(chosen.shown, 'arrow keys show the name at once');
  assert.equal(chosen.label, chosen.title);
  const at = await hub(h => {
    const c = h.state.hover;
    return c ? ([h.state.X[c.at], h.state.X[c.at + 1]] as const) : null;
  });
  assert.ok(at);
  await page.mouse.move(at[0], at[1]);
  await page.mouse.down();
  await label.waitFor({ state: 'hidden' });
  await page.mouse.move(at[0] + 30, at[1], { steps: 3 });
  await page.mouse.up();
  await page.waitForFunction('!window.hub.state.running');
  const openAt = await freeCard();
  await page.mouse.move(openAt.x, openAt.y);
  await label.waitFor({ state: 'visible', timeout: 3000 });
  await page.mouse.click(openAt.x, openAt.y);
  await label.waitFor({ state: 'hidden' });
  await page.waitForSelector('#room.live', { timeout: 30_000 });
  await hub(h => h.state.hide());
  await page.waitForFunction('!window.hub.state.open && !window.hub.state.running');
  // Among the cards that were found too, and never on a neighbor.
  await page.mouse.move(5, 5);
  await hub(h => h.find('wiki'));
  await page.waitForFunction('!window.hub.state.running');
  const hit = await freeCard();
  await page.mouse.move(hit.x, hit.y);
  await label.waitFor({ state: 'visible', timeout: 3000 });
  assert.equal(await page.locator('#titlename').textContent(), hit.title);
  await page.mouse.move(5, 5);
  await label.waitFor({ state: 'hidden' });
  await hub(h => h.find(''));
  await page.waitForFunction('!window.hub.state.running');

  await page.locator('#q').fill('тихая');
  await page.waitForFunction('document.getElementById("found")?.textContent === "1"');
  await page.waitForFunction('!window.hub.state.running');
  await hub(h => h.state.show(h.state.items.find(c => c.on && !c.under)!));
  await page.waitForSelector('#room.live');
  await page.waitForFunction('!window.hub.state.running');
  await flip();
  await page.waitForSelector('#back-side:not([hidden])');
  assert.equal(await why.inputValue(), 'Тихая страница');
  await hub(h => h.state.hide());
  await page.waitForFunction('!window.hub.state.open && !window.hub.state.running');
  await page.locator('#q').fill('');
  await page.waitForFunction('!window.hub.state.running');
  const root = '/@fs' + new URL('../../src/', import.meta.url).pathname;
  // A collection made before there were deleted cards keeps everything.
  await page.evaluate(async root => {
    const q = indexedDB.open('collection', 1);
    q.onupgradeneeded = () => {
      const cards = q.result.createObjectStore('cards', { keyPath: 'page' });
      cards.createIndex('groups', 'groups', { multiEntry: true });
      cards.put({ page: 'https://old.example/', groups: ['old'], made: 1 });
      q.result.createObjectStore('groups', { keyPath: 'id' }).put({ id: 'old', name: 'Old', made: 1 });
      q.result.createObjectStore('pictures', { keyPath: 'page' }).put({ page: 'https://old.example/', changed: 1 });
    };
    await new Promise(done => {
      q.onsuccess = done;
    });
    q.result.close();
    const db: typeof import('../../src/store/cards') = await import(root + 'store/cards.ts'),
      { cards, groups } = await db.readAll(),
      kept = await db.readPicture('https://old.example/');
    if (cards.length !== 1 || groups[0]?.name !== 'Old' || !kept) throw Error('The older collection is lost');
    await db.removeCards(['https://old.example/']);
    await db.removeGroup('old');
    if ((await db.readDeleted()).length !== 1) throw Error('The older collection has no place for deleted cards');
    await db.eraseCards(['https://old.example/']);
  }, root);
  await page.evaluate(async root => {
    const db: typeof import('../../src/store/cards') = await import(root + 'store/cards.ts');
    const { createKept }: typeof import('../../src/hub/kept') = await import(root + 'hub/kept.ts');
    const { readPortrait }: typeof import('../../src/page/portrait') = await import(root + 'page/portrait.ts');
    const tiles: import('../../src/engine/types').Tile[] = [];
    if (JSON.stringify(readPortrait(tiles)) !== JSON.stringify(readPortrait()) || !tiles.length)
      throw Error('Reader mismatch');
    const src = await createKept(),
      card = {
        ...window.hub.state.items.at(-1)!.card,
        page: 'https://demo.example/one',
        groups: [] as string[],
        icon: '',
      };
    const check = (ok: unknown) => {
      if (!ok) throw Error('Collection check failed');
    };
    const { thumbnails }: typeof import('../../src/hub/textures') = await import(root + 'hub/textures.ts');
    const late = await createImageBitmap(new ImageData(1, 1)),
      current = await createImageBitmap(new ImageData(1, 1));
    const jobs: ((image: ImageBitmap | null) => void)[] = [];
    const missing: string[] = [];
    const uploaded: TexImageSource[] = [];
    const tilesCache = thumbnails(
      {
        capacity: 1,
        data: new Float32Array(1),
        small: (_, image) => {
          if (image instanceof ImageBitmap) uploaded.push(image);
        },
      },
      { picture: c => c.page, small: () => new Promise<ImageBitmap | null>(done => jobs.push(done)) },
      () => {},
      c => missing.push(c.page),
    );
    for (const page of ['first', 'second']) {
      tilesCache.use(page, { ...card, page }, 0);
      tilesCache.flush();
    }
    jobs[1](current);
    jobs[0](late);
    await Promise.resolve();
    check(uploaded.length === 1 && uploaded[0] === current && late.width === 0 && current.width === 0);
    for (const page of ['evicted', 'missing']) {
      tilesCache.use(page, { ...card, page }, 0);
      tilesCache.flush();
    }
    jobs[2](null);
    jobs[3](null);
    await Promise.resolve();
    check(missing.length === 1 && missing[0] === 'missing');
    await db.putCard(card.page, () => card);
    await src.putGroup({ name: 'Test', id: 'a', made: 1 });
    card.groups = ['a'];
    await src.regroup([card]);
    check((await db.getCard(card.page))?.groups[0] === 'a');
    // An older collection: of several packs the last one stays, also in the database.
    await src.putGroup({ name: 'Second', id: 'b', made: 2 });
    await db.putCard(card.page, was => was && { ...was, groups: ['b', 'a', 'gone'] });
    check((await src.read()).cards[0].groups.join() === 'a');
    check((await db.getCard(card.page))?.groups.join() === 'a');
    await db.removeGroup('b');
    await db.removeGroup('a');
    check(!(await db.getCard(card.page))?.groups.length);
    check((await src.small(card)) === null && !src.ready(card));
    const canvas = document.createElement('canvas');
    canvas.width = 420;
    canvas.height = 500;
    canvas.getContext('2d')!.fillRect(0, 0, 210, 500);
    await src.redrawn(card, canvas);
    const p = await db.readPicture(card.page);
    if (!p?.thumbnail) throw Error('Thumbnail missing');
    for (const thumbnail of [p.thumbnail, undefined]) {
      await db.putPicture({ ...p, thumbnail });
      const small = await src.small(card);
      check(small instanceof ImageBitmap && small.width === 168 && small.height === 200);
      if (small instanceof ImageBitmap) small.close();
    }
    // A deleted card waits with its picture, comes back with it, and is gone with it.
    const day = 864e5,
      pages = [card.page],
      waiting = async () => (await db.readDeleted()).map(c => c.page).join();
    card.groups = ['gone-pack'];
    await src.regroup([card]);
    await src.remove([card]);
    check(!(await src.read()).cards.length && (await waiting()) === card.page);
    check(await db.readPicture(card.page));
    check((await db.restoreCards(pages, 0)) === 0 && (await waiting()) === card.page); // no room
    check(String(await src.restore(pages)) === card.page && (await waiting()) === '');
    check((await src.read()).cards[0].groups.length === 0 && !('deleted' in (await db.getCard(card.page))!));
    check(!((await src.restore(pages)) as string[]).length);
    await src.erase(pages); // it is in the collection, so nothing happens
    check((await db.getCard(card.page)) && (await db.readPicture(card.page)));
    await db.removeCards(pages, Date.now() - 29.5 * day);
    check((await waiting()) === card.page && db.daysLeft((await db.readDeleted())[0].deleted) === 1);
    await db.putCard(card.page, () => card); // made anew
    check((await waiting()) === '');
    await db.removeCards(pages, Date.now() - 30 * day);
    check((await waiting()) === '' && !(await db.readPicture(card.page)));
    await db.putCard(card.page, () => card);
    await db.putPicture(p);
    await src.remove([card]);
    await src.erase(pages);
    check((await waiting()) === '' && !(await db.readPicture(card.page)));
    // One that is made anew is not among the deleted.
    await db.putCard(card.page, () => card);
    await src.remove([card]);
    const { deleted: _, ...anew } = (await db.readDeleted())[0];
    await db.putCard(card.page, () => anew);
    check((await waiting()) === '');
    // What an import or a file writes is told about the deleted ones, but not about those whose time is over.
    await src.remove([card]);
    await db.change((was, gone) => {
      check(!was.cards.length && gone.length === 1 && gone[0].page === card.page && !('deleted' in gone[0]));
      return { cards: [{ ...gone[0], groups: ['no more'] }], groups: [] };
    });
    check((await waiting()) === '' && !(await src.read()).cards[0].groups.length);
    await db.removeCards(pages, Date.now() - 31 * day);
    await db.change((_, gone) => {
      check(!gone.length);
      return { cards: [card], groups: [] };
    });
    card.groups = [];
    check((await src.read()).cards.length === 1);
    // A note is not the design, and one that the database did not get in time is there on the next visit.
    const { changed } = card;
    card.note = 'Why';
    card.noted = 5;
    await src.note(card);
    const noted = await db.getCard(card.page);
    check(noted?.note === 'Why' && noted.changed === changed && localStorage.getItem('collection-notes') === null);
    card.called = 'Mine';
    card.renamed = 5;
    await src.rename(card);
    const renamed = await db.getCard(card.page);
    check(renamed?.called === 'Mine' && renamed.title === card.title && renamed.changed === changed);
    await src.rename({ ...card, called: 'Older', renamed: 4 });
    check((await db.getCard(card.page))?.called === 'Mine');
    // It stays when the card is made from its page.
    await db.putCard(card.page, was => was && { ...was, early: true });
    check(await src.remake?.({ ...card, early: true }, { ...card.portrait, title: 'From the page' }, ''));
    const made = await db.getCard(card.page);
    check(made?.called === 'Mine' && !made.early);
    localStorage.setItem('collection-notes', JSON.stringify({ [card.page]: { called: 'Half', renamed: 6 } }));
    const half = (await src.read()).cards[0];
    check(half.called === 'Half' && half.note === 'Why' && localStorage.getItem('collection-notes') === null);
    localStorage.setItem('collection-notes', JSON.stringify({ [card.page]: { note: 'Later', noted: 6 } }));
    check((await src.read()).cards[0].note === 'Later' && localStorage.getItem('collection-notes') === null);

    await src.remove([card]);
  }, root);
  // The layer over a site, with an invented browser: what is typed about a new card stays between the person and the card.
  await page.setViewportSize({ width: 1200, height: 760 });
  await page.route('**/a-site', route =>
    route.fulfill({ contentType: 'text/html', body: '<body style="background:#fff"><h1>A site</h1></body>' }),
  );
  await page.goto(`${server.resolvedUrls!.local[0]}a-site#/one?id=1`);
  await page.evaluate(async root => {
    const sent: unknown[] = [];
    Object.assign(window, { sent, heard: 0 });
    Object.assign(globalThis, {
      chrome: { runtime: { sendMessage: async (m: unknown) => sent.push(structuredClone(m)) > 0 } },
    });
    for (const t of ['keydown', 'keyup', 'keypress', 'input'])
      document.addEventListener(t, () => (window as unknown as { heard: number }).heard++, true);
    const { install }: typeof import('../../src/overlay/overlay') = await import(root + 'overlay/overlay.ts'),
      { readPortrait }: typeof import('../../src/page/portrait') = await import(root + 'page/portrait.ts'),
      cv = document.createElement('canvas');
    [cv.width, cv.height] = [innerWidth, innerHeight];
    (cv.getContext('2d') as CanvasRenderingContext2D).fillRect(0, 0, 600, 600);
    install();
    const data = () => ({
      shot: cv.toDataURL('image/jpeg'),
      blocks: [],
      portrait: readPortrait(),
      page: location.href,
      saved: null,
      note: 'From before',
    });
    Object.assign(window, { data });
    // The page has moved on to another route since it was read.
    const old = data();
    location.hash = '#/two';
    await globalThis.__siteCard?.open(old);
    if (globalThis.__siteCard?.shown || (await globalThis.__siteCard?.make(old))) throw Error('Another page');
    location.hash = '#/one?id=1';
  }, root);
  const sent = () => page.evaluate('window.sent.filter(m => m.kind === "save")') as Promise<SaveMessage[]>,
    lay = async () => {
      await page.evaluate('globalThis.__siteCard.open(window.data())');
      await page.waitForSelector('#ask.on');
    },
    lifted = () => page.waitForSelector('#site-card-stage', { state: 'detached' }),
    memo = page.locator('#memo');
  await lay();
  assert.equal(await memo.inputValue(), 'From before');
  await memo.click();
  await page.keyboard.press('End');
  await page.keyboard.type(' and now');
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate('window.heard'), 0, 'the site hears nothing');
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'site-card-stage');
  assert.equal(await page.locator('#ask.on').count(), 1);
  await page.keyboard.press('Escape');
  await lifted();
  assert.deepEqual(await sent(), [], 'closed without saving');
  // Left as it was, it is not sent; Save page asked for with the keys takes along what is being typed.
  await lay();
  await page.locator('#keep-it').click();
  await lifted();
  await lay();
  await memo.fill('Half a wo');
  assert.equal(await page.evaluate('globalThis.__siteCard.keep()'), true);
  await lifted();
  const [untouched, typed] = await sent();
  assert.equal('note' in untouched, false);
  assert.equal(typed.note, 'Half a wo');
  assert.match(typed.portrait.url ?? '', /a-site#\/one\?id=1$/);
  assert.deepEqual(errors, []);
  console.log('ok collection, storage, page reader, layer over a site');
} finally {
  await close();
}
