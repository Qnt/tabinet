// The demo collection by keyboard: where the focus is, what Delete does, leafing through open cards.
// node tests/browser/keys.ts [folder for screenshots]
import assert from 'node:assert/strict';
import { join } from 'node:path';
import type { Hub } from '../../src/hub/hub';
import type { HubSource } from '../../src/hub/source';
import { openDemo } from './demo.ts';

const shots = process.argv[2],
  errors: string[] = [],
  { page, hub, close } = await openDemo({ viewport: { width: 1280, height: 800 } }, async page => {
    page.on('pageerror', e => errors.push(e.stack ?? e.message));
  });
try {
  const rest = () => page.waitForFunction('!window.hub.state.running', null, { timeout: 60_000 }),
    key = (...keys: string[]) => keys.reduce((p, k) => p.then(() => page.keyboard.press(k)), Promise.resolve()),
    focus = () => page.evaluate(() => document.activeElement?.id || document.activeElement?.tagName),
    amount = () => hub(h => h.state.items.length),
    title = () => hub(h => h.state.hover?.pack?.name ?? h.state.hover?.card.title ?? null),
    opened = () => hub(h => h.state.open?.card.title ?? null),
    says = () => page.locator('#say').textContent(),
    shoot = (name: string) => (shots ? page.screenshot({ path: join(shots, `${name}.png`) }) : null),
    toCard = async () => {
      for (let i = 0; i < 12 && (await hub(h => !h.state.hover || !!h.state.hover.pack)); i++) await key('ArrowRight');
      assert.ok(await hub(h => h.state.hover && !h.state.hover.pack), 'the arrows reach a card');
    };
  await rest();
  const all = await amount();

  // Tab gives the first pack or card at once.
  await key('Tab');
  assert.equal(await focus(), 'cards');
  assert.ok(await title(), 'something is chosen');
  await rest();
  await shoot('focus-pack');
  await toCard();
  await rest();
  await shoot('focus-card');

  // A card on which the pointer rests is not deleted; Backspace after a search corrects the search.
  const spot = await hub(h => {
    const c = h.state.items.find(c => c.on && !c.pack && h.state.X[c.at + 1] > 60 && h.state.X[c.at + 1] < 600);
    return c ? [h.state.X[c.at], h.state.X[c.at + 1]] : null;
  });
  assert.ok(spot);
  await page.mouse.move(spot[0], spot[1]);
  await page.mouse.move(spot[0] + 2, spot[1]);
  await key('Delete', 'Backspace');
  assert.equal(await amount(), all);
  await page.keyboard.type('wiki');
  assert.equal(await focus(), 'q');
  await key('Enter');
  assert.equal(await focus(), 'cards');
  assert.ok(await title(), 'the first one that was found');
  assert.equal(await opened(), null);
  await key('Backspace');
  assert.equal(await page.locator('#q').inputValue(), 'wik');
  assert.equal(await amount(), all);
  await key('Escape');
  assert.equal(await focus(), 'cards');
  await key('/', 'Backspace', 'Escape');
  assert.equal(await focus(), 'cards', 'Escape leaves an empty search too');

  // Deleting goes on with the next card. Nothing is told about it, and the keys don't take it back: "Recently deleted" does.
  await page.mouse.move(2, 2);
  await hub(h => h.go('all'));
  await page.evaluate(() => document.getElementById('cards')?.focus());
  await toCard();
  const one = await title();
  await key('Delete');
  assert.equal(await amount(), all - 1);
  assert.equal(await focus(), 'cards');
  assert.match((await says()) ?? '', /^“.*” deleted$/);
  assert.ok(!(await page.locator('#toast').isVisible()));
  const two = await title();
  assert.ok(two && two !== one, 'the next card is chosen');
  await key('Control+z');
  assert.equal(await amount(), all - 1);
  await rest();

  // With an open card the keys take back its design, a step at a time.
  await toCard();
  await key('Enter');
  await page.waitForSelector('#room.live', { timeout: 30_000 });
  await rest();
  const design = () => hub(h => JSON.stringify(h.state.open?.card.card));
  const plain = await design();
  await page.click('#roll');
  assert.notEqual(await design(), plain);
  await page.waitForTimeout(1500);
  await key('Control+z');
  assert.equal(await design(), plain);
  await key('Control+z');
  assert.equal(await design(), plain);
  assert.equal(await amount(), all - 1);
  await key('Escape');
  await rest();

  // Leafing: the order of the list, no way past its end, back to the card that was open last.
  await toCard();
  const order = await hub(h => h.state.items.filter(i => !i.card.groups.length).map(i => i.card.title));
  const from = order.indexOf((await title()) ?? '');
  assert.ok(from >= 0);
  await key('Enter');
  assert.equal(await focus(), 'room');
  await page.waitForSelector('#room.live', { timeout: 30_000 });
  await rest();
  await key('ArrowRight');
  assert.equal(await opened(), order[from + 1]);
  assert.match((await says()) ?? '', /, \d+ of \d+$/);
  await page.waitForTimeout(60);
  await shoot('leaf-moving');
  await key('ArrowRight', 'ArrowRight', 'ArrowLeft');
  assert.equal(await opened(), order[from + 2]);
  await page.waitForSelector('#room.live', { timeout: 30_000 });
  await rest();
  await shoot('leaf');
  // Nothing that is out of sight gets the focus.
  const passed: string[] = [];
  for (let i = 0; i < 12; i++) {
    await key('Tab');
    passed.push((await focus()) ?? '');
  }
  for (const id of ['q', 'more', 'cards', 'packname']) assert.ok(!passed.includes(id), `${id}: ${passed}`);
  assert.ok(passed.includes('roll') && passed.includes('visit'), String(passed));
  await page.evaluate(() => document.getElementById('room')?.focus());
  // In the menu the arrows belong to the menu.
  const now = await opened();
  await page.evaluate(() => document.getElementById('tune')?.click());
  await key('ArrowRight');
  assert.equal(await opened(), now);
  await key('Escape', 'Escape');
  assert.equal(await opened(), null);
  assert.equal(await focus(), 'cards');
  assert.equal(await title(), now, 'the card that was open last is chosen');
  await rest();
  await shoot('closed');

  // A pack: into it, through it, back to it.
  const pack = await hub(h => h.state.spots[0].pack.name);
  await hub(h => {
    h.state.scroll.all = 0;
    h.go('all');
  });
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await rest();
  await page.evaluate(() => document.getElementById('cards')?.focus());
  await key('ArrowUp', 'ArrowUp', 'ArrowUp');
  for (let i = 0; i < 8 && (await title()) !== pack; i++) await key('ArrowLeft');
  assert.equal(await title(), pack);
  await key('Enter');
  assert.ok(await hub(h => !!h.state.opened && !!h.state.hover && !h.state.hover.pack), 'its first card is chosen');
  await rest();
  await shoot('pack');
  const inside = await hub(h => h.state.spots[0].pack.list.map(c => c.card.title));
  await key('Enter');
  for (let i = 0; i < inside.length + 1; i++) await key('ArrowRight');
  assert.equal(await opened(), inside.at(-1), 'the end of the pack');
  await key('Escape');
  assert.equal(await title(), inside.at(-1));
  await key('Escape');
  assert.equal(await focus(), 'cards');
  assert.equal(await title(), pack);

  // The list of packs gives the focus back.
  await toCard();
  await key('Enter');
  await page.waitForSelector('#room.live', { timeout: 30_000 });
  // The upper floor of the bar opens on its first button; Escape puts away one thing at a time.
  await page.locator('#acts').focus();
  await key('Enter');
  assert.equal(await focus(), 'tune');
  await page.locator('#pack').focus();
  await key('Enter', 'Escape');
  assert.equal(await focus(), 'pack');
  await key('Escape');
  assert.equal(await focus(), 'acts');
  assert.equal(await page.locator('#tune').isVisible(), false);
  assert.ok(await opened(), 'the card is still open');

  // A closed pack is leafed through by the pointer that crosses it; the tab above it opens it too.
  await key('Escape');
  await page.mouse.move(1278, 400);
  await rest();
  const [x, y, w, amountIn] = await hub(h => {
    const s = h.state.spots[0];
    return [s.x, s.y, s.w, s.pack.list.length];
  });
  await page.mouse.move(x - w * 0.4, y);
  await rest();
  assert.equal(await hub(h => h.state.riffle?.i), 0);
  await page.mouse.move(x + w * 0.45, y);
  await page.waitForFunction(n => window.hub.state.riffle?.i === n, Math.min(amountIn, 10) - 1);
  await rest();
  await shoot('leafed');
  await page.mouse.move(1278, 400);
  await rest();
  assert.equal(await hub(h => h.state.riffle), null);
  assert.ok(
    await hub(h => {
      const { B, T, X, items, spots } = h.state;
      return items
        .filter(c => c.pack === spots[0].pack)
        .every(c => [0, 1, 2, 3, 4].every(k => T[c.at + k] === B[c.at + k] && X[c.at + k] === B[c.at + k]));
    }),
    'leafed cards settle back into the folder after the pointer leaves',
  );
  await page.mouse.click(x - w * 0.35, y - w * 0.68);
  assert.ok(await hub(h => !!h.state.opened), 'the tab opens the pack');
  await rest();
  // Its tab leaves the sheet bit by bit while the list is scrolled, also when it has stood at the top for a while.
  const full = page.viewportSize();
  await page.setViewportSize({ width: 1000, height: 420 });
  await rest();
  const loose = async (by: number) => {
    await page.mouse.move(500, 300);
    await page.mouse.wheel(0, by);
    await page.waitForTimeout(100);
    await rest();
    return page.evaluate(() => Number(document.getElementById('inside')?.style.getPropertyValue('--loose')));
  };
  const way: number[] = [];
  for (let i = 0; i < 20; i++) way.push(await loose(5));
  assert.equal(way[0], 0, 'the tab starts as a part of the sheet');
  assert.equal(way.at(-1), 1, 'the tab is a piece of its own over the cards');
  assert.ok(
    way.every((v, i) => !i || (v >= way[i - 1] && v - way[i - 1] < 0.4)),
    `the tab leaves the sheet without a jump: ${way}`,
  );
  assert.equal(await loose(-400), 0, 'the tab is a part of the sheet again');
  if (full) await page.setViewportSize(full);
  await rest();
  await page.keyboard.press('Escape');
  await rest();

  // Recently deleted: what was deleted comes back into its place, or is gone for good.
  const bin = async () => {
      await page.click('#more');
      await page.click('#deleted');
      await page.locator('#bin').waitFor();
      return page.locator('#gonecards button').count();
    },
    pages = () => hub(h => h.state.items.map(c => c.card.page));
  const before = await pages();
  let waiting = await bin();
  await page.keyboard.press('Escape');
  await page.focus('#cards');
  await toCard();
  await key('Delete');
  await toCard();
  await key('Delete');
  assert.equal(await bin(), waiting + 2);
  assert.equal(await focus(), 'binclose');
  assert.ok(await page.locator('#binyes').isDisabled(), 'nothing is chosen yet');
  await page.locator('#gonecards button').nth(0).click();
  await page.locator('#gonecards button').nth(1).click();
  await shoot('deleted');
  await page.click('#binyes');
  await rest();
  assert.deepEqual(await pages(), before, 'both are where they were');
  assert.equal(await says(), '2 cards restored');
  await rest();
  await page.focus('#cards');
  await toCard();
  await key('Delete');
  waiting = await bin();
  await page.locator('#gonecards button').first().click();
  await page.click('#binno');
  assert.match((await page.locator('#binsays').textContent()) ?? '', /can’t be undone/);
  await shoot('deleted-sure');
  await page.keyboard.press('Escape');
  assert.ok(await page.locator('#bin').isVisible(), 'Escape takes only the question back');
  await page.click('#binno');
  await page.click('#binyes');
  await page.waitForFunction(n => document.querySelectorAll('#gonecards button').length === n, waiting - 1);
  await page.keyboard.press('Escape');
  await rest();

  // When it can't be done, the sheet says so.
  await bin();
  await page.locator('#gonecards button').first().click();
  await page.click('#binno');
  await page.evaluate(() => {
    const real = Map.prototype.delete;
    Map.prototype.delete = () => {
      Map.prototype.delete = real;
      throw Error('refused');
    };
  });
  await page.click('#binyes');
  await page.locator('#binsays', { hasText: 'Couldn’t delete the cards. Try again.' }).waitFor();
  await page.click('#binclose');

  // Of a site with two cards one is deleted inside its pack: the other one goes on in the grid, nothing is stuck.
  await hub(h => h.go('site'));
  await rest();
  const pair = await hub(h => {
    const p = h.state.spots.find(s => s.pack.list.length === 2)?.pack;
    if (p) h.state.enter(p);
    return p?.list.map(c => c.card.title);
  });
  assert.ok(pair, 'a site with two cards');
  await rest();
  await page.focus('#cards');
  await key('ArrowRight');
  const first = await title();
  assert.ok(first && pair.includes(first), 'a card of the pack is chosen');
  await key('Delete');
  await rest();
  assert.equal(await hub(h => h.state.opened), null);
  assert.ok(!(await page.locator('#inside').isVisible()) && (await page.locator('#bar').isVisible()));
  assert.equal(
    await title(),
    pair.find(t => t !== first),
    'the other card is chosen',
  );
  before.pop(); // one card fewer from here on

  // A title is stored when the page goes away while it is being written.
  await key('Enter');
  await page.waitForSelector('#room.live', { timeout: 30_000 });
  await page.click('#rename');
  await page.keyboard.type('Half a ti');
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  assert.equal(await hub(h => h.state.open?.card.called), 'Half a ti');
  await page.keyboard.type('tle');
  await key('Enter');
  assert.equal(await hub(h => h.state.open?.card.called), 'Half a title', 'and it can be written on');
  await key('Escape');
  await hub(h => h.go('all'));
  await rest();

  // A pack made in another view or inside an opened pack is shown among all cards and gets its name there.
  const make = async () => {
    await page.focus('#cards');
    await key('ArrowRight');
    const at = await hub(h => {
      const c = h.state.items.find(c => c === h.state.hover) ?? h.state.hover;
      return c && !c.pack ? [h.state.X[c.at], h.state.X[c.at + 1]] : null;
    });
    assert.ok(at, 'a card to put into a new pack');
    await page.keyboard.down('Shift');
    await page.mouse.click(at[0], at[1]);
    await page.keyboard.up('Shift');
    await page.click('#bundle');
    await page.click('#packs .fresh');
    await page.locator('.rename').waitFor();
    assert.ok(await hub(h => h.state.axis === 'all' && !h.state.opened));
    const name = await page.locator('.rename').inputValue();
    await key('Enter');
    await rest();
    await hub(h => {
      const p = h.state.spots.find(s => s.pack.own)?.pack;
      if (p) h.state.enter(p);
    });
    await rest();
    assert.equal(await page.inputValue('#packname'), name);
  };
  await hub(h => h.go('site'));
  await rest();
  await hub(h => h.state.enter(h.state.spots[0].pack));
  await rest();
  await make();
  await make(); // now from inside the pack that has just been made
  // A card is dragged out of the pack: the plate it was dropped on is not lit for the next one.
  const held = await hub(h => {
    const c = h.state.items.find(c => c.on && c.card.groups.includes(h.state.opened?.slice(4) ?? ''));
    return c ? [h.state.X[c.at], h.state.X[c.at + 1]] : null;
  });
  assert.ok(held);
  await page.mouse.move(held[0], held[1]);
  await page.mouse.down();
  await page.mouse.move(held[0], held[1] + 20, { steps: 3 });
  const out = await page.locator('#out').boundingBox();
  assert.ok(out);
  await page.mouse.move(out.x + out.width / 2, out.y + out.height / 2, { steps: 5 });
  assert.equal(await page.locator('#out.aim').count(), 1);
  await key('Escape');
  assert.equal(await page.locator('#out.aim').count(), 0);
  await page.mouse.up();
  await rest();
  for (let i = 0; i < 2; i++) {
    await page.click('#disband');
    await page.click('#ungroupyes');
    await rest();
    if (!i)
      await hub(h => {
        const p = h.state.spots.find(s => s.pack.name === 'New pack')?.pack;
        if (p) h.state.enter(p);
      });
    await rest();
  }

  // The places of deleted cards that have come back are not used up: more of them than there is room for, in turns.
  await page.evaluate(async () => {
    const { hub, sample } = window as unknown as { hub: Hub; sample: HubSource & { amount(n: number): void } };
    sample.amount(500);
    await hub.read();
    for (let i = 0; i < 5; i++) {
      const gone = hub.state.items.slice(0, 499).map(c => c.card);
      await sample.remove(gone);
      hub.state.items.splice(0, 499);
      await sample.restore(gone.map(c => c.page));
      await hub.read();
    }
    sample.amount(137);
  });
  assert.ok(await hub(h => h.state.items.length === 500 && h.state.items.every(c => c.at >= 0)));
  await hub(h => h.read());
  await rest();

  // Ungroup asks once more. Escape and Keep leave the pack as it is, open.
  const packs = await hub(h => h.state.groups.length),
    had = await amount();
  await hub(h => h.state.enter(h.state.spots[0].pack));
  await rest();
  await page.click('#disband');
  assert.equal(await focus(), 'ungroupno');
  await page.waitForTimeout(250);
  await shoot('ungroup');
  await key('Escape');
  assert.equal(await focus(), 'disband');
  assert.ok(!(await page.locator('#ungroup').isVisible()) && (await hub(h => !!h.state.opened)));
  await key('Enter', 'Enter');
  assert.ok(!(await page.locator('#ungroup').isVisible()));
  assert.equal(await hub(h => h.state.groups.length), packs);
  await page.click('#disband');
  await page.click('#ungroupyes');
  await rest();
  assert.equal(await hub(h => h.state.groups.length), packs - 1);
  assert.equal(await amount(), had, 'the cards stay');
  assert.equal(await hub(h => h.state.opened), null);

  // A message that came in the grid does not lie over the title of a card opened after it.
  await page.focus('#cards');
  await toCard();
  await page.keyboard.press('Enter');
  await page.locator('#about').waitFor();
  await rest();
  for (const width of [1280, 1180, 1000, 780, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await page.mouse.move(width / 2, 300);
    await rest();
    await hub(h => h.tell('Couldn’t save. Reload the page and try again'));
    const apart = await page.evaluate(() => {
      const [a, b] = ['toast', 'dock'].map(id => document.getElementById(id)?.getBoundingClientRect());
      return (
        !!a?.width && !!b?.width && (a.left >= b.right || b.left >= a.right || a.top >= b.bottom || b.top >= a.bottom)
      );
    });
    assert.ok(apart, `the message is clear of the bar at ${width}`);
  }
  assert.deepEqual(errors, []);
  console.log('ok keyboard, deleting, leafing');
} finally {
  await close();
}
