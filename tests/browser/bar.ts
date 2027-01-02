// The bar of an opened card in the demo collection: presses that come early or twice, the floor over it, a window that changes.
import assert from 'node:assert/strict';
import { openDemo } from './demo.ts';

const errors: string[] = [],
  { page, hub, close } = await openDemo({ viewport: { width: 1000, height: 700 } }, async page => {
    page.on('pageerror', e => errors.push(e.stack ?? e.message));
  });
try {
  const live = () => page.waitForSelector('#room.live', { timeout: 30_000 }),
    rest = () => page.waitForFunction('!window.hub.state.running', null, { timeout: 60_000 }),
    raised = async () => (await page.locator('#acts').getAttribute('aria-expanded')) === 'true',
    tuning = () => page.evaluate(() => document.body.classList.contains('tuning')),
    design = () => hub(h => JSON.stringify(h.state.open?.card.card)),
    tabs = () => page.context().pages().length;
  await rest();

  // The second half of a double click on a tile lands on the bar: it changes nothing and leads nowhere.
  await hub(h => h.state.show(h.state.items[3]));
  const plain = await design();
  for (const id of ['roll', 'visit', 'acts', 'rename']) {
    const at = await page.locator(`#${id}`).boundingBox();
    assert.ok(at);
    await page.evaluate(() => document.body.click()); // the first half was elsewhere
    await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
    await page.mouse.down({ clickCount: 2 });
    await page.mouse.up({ clickCount: 2 });
  }
  await live();
  await rest();
  assert.equal(await design(), plain);
  assert.equal(await raised(), false);
  assert.equal(await page.locator('#retitle').count(), 0);
  assert.equal(tabs(), 1);

  // Edit, pressed while the next card is still being made, opens its menu as soon as it is there.
  await page.click('#acts');
  await hub(h => {
    h.state.show(h.state.items[5]);
    document.getElementById('tune')?.click();
  });
  assert.equal(await tuning(), false);
  await live();
  await page.waitForFunction(() => document.body.classList.contains('tuning'));
  await rest();
  assert.equal(await tuning(), true, 'the menu stays');

  // The window gets narrow while the menu is open: the card comes back over the bar, which has two rows now.
  await page.setViewportSize({ width: 500, height: 520 });
  await page.locator('#close').click();
  await page.waitForFunction(() => !document.body.classList.contains('tuning'));
  await rest();
  const [low, top] = await hub(h => {
    const s = h.state.face.spot();
    return [s.y + s.h, document.getElementById('line')?.getBoundingClientRect().top ?? 0];
  });
  assert.ok(low <= top, `the card ends at ${low}, the bar begins at ${top}`);
  await page.setViewportSize({ width: 1000, height: 700 });
  await rest();

  // "..." leaves the focus where it was, so Enter and Space still belong to the card.
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  if (!(await raised())) await page.click('#acts');
  assert.notEqual(await page.evaluate(() => document.activeElement?.id), 'acts');
  // On the back Escape in the note is for the note, and a press that puts the floor away does not follow the address.
  await page.click('#turn');
  await page.waitForSelector('#back-side:not([hidden])', { timeout: 30_000 });
  await page.waitForFunction(() => document.activeElement?.id === 'why');
  await page.keyboard.type('Not this');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#why').inputValue(), '');
  assert.equal(await raised(), true);
  await page.click('#back-link');
  await page.waitForTimeout(300);
  assert.equal(await raised(), false);
  assert.equal(tabs(), 1);
  assert.deepEqual(errors, []);
  console.log('The bar works');
} finally {
  await close();
}
