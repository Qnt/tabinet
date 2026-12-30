// The page that already has a card, in the prototype: the card at once, with the ordinary buttons to change it.
// Run after `bun run lab:build`: node tests/browser/kept.ts [folder for screenshots]
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join } from 'node:path';
import { chromium } from 'playwright';
import type { CardView } from '../../src/card/view';

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' },
  dist = new URL('../../playground/dist/', import.meta.url).pathname,
  shots = process.argv[2];
const server = createServer((q, r) => {
  const path = (q.url || '/').split('?')[0];
  try {
    const body = readFileSync(join(dist, path === '/' ? 'index.html' : path));
    r.setHeader('content-type', TYPES[extname(path)] || (path === '/' ? 'text/html' : 'image/jpeg')).end(body);
  } catch {
    r.writeHead(404).end();
  }
}).listen(0);
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const KEY = 'cards-lab-1';

try {
  for (const [name, width, height, touch] of [
    ['wide', 1280, 760, false],
    ['low', 1000, 520, false],
    ['phone', 390, 800, true],
  ] as const) {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch }),
      p = await context.newPage(),
      errors: string[] = [];
    p.on('pageerror', e => errors.push(e.message));
    p.on('console', m => {
      if (m.type() === 'error' && !/GPU stall|GL Driver|Failed to load resource/.test(m.text())) errors.push(m.text());
    });
    await p.route(/fonts\.googleapis/, r => r.abort());
    await p.goto(`http://localhost:${(server.address() as AddressInfo).port}/`);
    const shoot = (n: string) => (shots ? p.screenshot({ path: join(shots, `${name}-${n}.png`) }) : null);
    const entry = () => p.evaluate(k => JSON.parse(localStorage.getItem(k) || '{}').harbor, KEY);
    const finished = () => p.waitForFunction(() => !document.getElementById('tools')?.classList.contains('off'));
    const on = (id: string) => p.waitForSelector(`#${id}.on`);
    const page = () => p.waitForFunction(() => document.getElementById('make')?.textContent === 'Open card');
    const make = p.locator('#make');

    await p.waitForSelector('#make:not(:disabled)');
    // A card just made waits for an answer: a press beside it does nothing, Escape lets it go.
    await make.click();
    await finished();
    assert.equal(await p.locator('#kept.on').count(), 0, 'a card just made has no date');
    await on('ask');
    await p.waitForTimeout(500);
    const ask = await p.locator('#ask').boundingBox();
    assert.ok(
      ask && ask.x >= 0 && ask.x + ask.width <= width && ask.y + ask.height <= height,
      'the note and the button fit',
    );
    await shoot('0-new');
    const room = await p.locator('#room').boundingBox();
    if (room) await p.mouse.click(room.x + 4, room.y + room.height / 2);
    await p.waitForTimeout(300);
    assert.equal(await p.locator('#ask.on').count(), 1);
    if (name === 'wide') {
      await p.locator('#tune').focus();
      await p.keyboard.press('Enter');
      await p.waitForTimeout(700);
      assert.equal(await p.locator('#ask.on').count(), 1, 'the button stays beside the menu');
      await shoot('0-new-menu');
      await p.keyboard.press('Escape');
    }
    // A note about it, only if the person wants one. The card and the page do not hear its keys.
    const memo = p.locator('#memo'),
      focus = () => p.evaluate(() => document.activeElement?.id);
    assert.notEqual(await focus(), 'memo', 'it does not ask for the keys');
    await p.evaluate(() => {
      Object.assign(window, { heard: 0 });
      for (const t of ['keydown', 'keyup', 'keypress', 'input'])
        document.addEventListener(t, () => (window as unknown as { heard: number }).heard++, true);
    });
    await memo.click();
    await p.keyboard.type('Two words');
    for (const key of ['ArrowLeft', 'ArrowRight', 'Control+z', 'End', 'Space', 'x']) await p.keyboard.press(key);
    assert.match(await memo.inputValue(), / x$/);
    await memo.fill('Two words');
    await p.evaluate(() => Object.assign(window, { heard: 0 }));
    await shoot('0-new-note');
    if (name === 'wide') {
      await p.locator('#tune').focus();
      await p.keyboard.press('Enter');
      await p.waitForTimeout(700);
      assert.equal(await memo.inputValue(), 'Two words', 'the text stays when the menu opens');
      const [row, menu] = [await p.locator('#ask').boundingBox(), await p.locator('#panel').boundingBox()];
      assert.ok(row && menu && row.x + row.width <= menu.x, 'it does not lie under the menu');
      await memo.click();
      await p.keyboard.press('Escape');
      assert.ok(await p.locator('#panel').isVisible(), 'Escape leaves only the note');
      await p.keyboard.press('Escape');
      await p.waitForSelector('#panel', { state: 'hidden' });
      await memo.click();
    }
    await p.evaluate(() => Object.assign(window, { heard: 0 }));
    await p.keyboard.press('Escape');
    assert.equal(await p.evaluate(() => (window as unknown as { heard: number }).heard), 0);
    assert.equal(await p.locator('#ask.on').count(), 1, 'Escape leaves only the note');
    assert.notEqual(await focus(), 'memo');
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => document.getElementById('make')?.textContent === 'Make a card');
    assert.equal(await entry(), undefined, 'nothing is stored without a yes');
    const landed = () => p.locator('#tabs').getAttribute('data-landed');
    assert.equal(await landed(), null, 'a card let go does not reach the icon');

    // The window under the icon may ask to keep a card that is still forming, and more than once.
    const early = () =>
      p.evaluate(async () => {
        const { view } = window as unknown as { view: CardView };
        view.open();
        return Promise.all([view.keep(), view.keep()]);
      });
    assert.deepEqual(await early(), [true, true]);
    await page();
    assert.ok((await entry()).card, 'stored as soon as it has formed');
    await p.evaluate(k => localStorage.removeItem(k), KEY);
    await p.reload();
    await p.waitForSelector('#make:not(:disabled)');
    const refused = await p.evaluate(async () => {
      const { view } = window as unknown as { view: CardView };
      view.open();
      const answer = view.keep();
      while (view.mode !== 'form') await new Promise(requestAnimationFrame);
      view.close();
      return answer;
    });
    assert.equal(refused, false, 'closing calls the wish off');
    await p.waitForFunction(() => document.getElementById('make')?.textContent === 'Make a card');
    assert.equal(await entry(), undefined);

    await p.mouse.move(1, 1);
    const still = () => p.locator('#stage').screenshot();
    const before = await still();
    await make.click();
    await on('ask');
    assert.equal(await memo.inputValue(), '', 'the note went with its card');
    if (name === 'wide') await p.locator('#keep-it').click();
    else {
      await memo.fill('Worth it');
      await memo.press('Enter');
      assert.equal(await focus(), 'keep-it');
      await p.keyboard.press('Enter');
    }
    for (const i of shots ? [1, 2, 3, 4, 5, 6] : []) await shoot(`0-flight-${i}`);
    await page();
    assert.ok((await entry()).card, 'stored');
    assert.equal((await entry()).note, name === 'wide' ? undefined : 'Worth it');
    assert.match((await landed()) || '', /^rgb\(\d+, \d+, \d+\)$/, 'the icon hears of the card and its color');
    await p.waitForTimeout(300);
    assert.ok(before.equals(await still()), 'the page lies as it did before the card');
    await p.evaluate(k => {
      const all = JSON.parse(localStorage.getItem(k) || '{}');
      all.harbor.made = new Date(new Date().getFullYear() - 1, 11, 12).getTime();
      localStorage.setItem(k, JSON.stringify(all));
    }, KEY);
    await p.reload();
    await p.waitForSelector('#make:not(:disabled)');
    const first = await entry();

    await make.click();
    await on('kept');
    await p.waitForTimeout(500);
    assert.match((await p.locator('#since').textContent()) || '', /^In your collection since December 12, \d{4}$/);
    await shoot('1-kept');
    const inside = async (id: string) => {
      const b = await p.locator(id).boundingBox();
      assert.ok(b && b.x >= 0 && b.y >= 0 && b.x + b.width <= width && b.y + b.height <= height, `${id} fits`);
    };
    await inside('#kept');

    // There is no choice between two cards: Shuffle changes the one there is, and one step back returns it.
    assert.equal(await p.locator('#renew, .keep').count(), 0);
    await p.keyboard.press('Escape');
    await page();
    assert.deepEqual(await entry(), first, 'looking at a card changes nothing');
    await make.click();
    await on('kept');
    await p.locator('#roll').focus();
    await p.keyboard.press('Enter');
    await p.waitForTimeout(shots ? 6000 : 1500); // drawn without a graphics card, a new design takes its time
    await shoot('2-shuffled');
    const second = await entry();
    assert.notDeepEqual(second.card, first.card);
    assert.equal(second.made, first.made);
    assert.equal(await p.locator('#ask.on').count(), 0, 'a stored card is not asked about again');
    await p.keyboard.press('Control+z');
    await p.waitForTimeout(900);
    assert.deepEqual((await entry()).card, first.card);

    // The window changes its size while a new design forms, then a press beside the card closes it.
    await p.locator('#roll').focus();
    await p.keyboard.press('Enter');
    await p.waitForTimeout(200);
    await p.setViewportSize({ width: width - 20, height });
    await p.waitForTimeout(1200);
    await on('kept');
    await inside('#kept');
    const kept = await entry();
    const again = await p.locator('#room').boundingBox();
    if (again) await p.mouse.click(again.x + 4, again.y + again.height / 2);
    await page();

    // Another site while the card is open.
    await make.click();
    await on('kept');
    await p.locator('#tabs button').nth(1).click();
    await p.waitForSelector('#make:not(:disabled)');
    await p.waitForTimeout(900);
    assert.deepEqual(await entry(), kept);
    await make.click();
    await finished();
    await shoot('3-other-site');
    await p.locator('#tabs button').nth(0).click(); // and away from a new card without an answer
    await p.waitForSelector('#make:not(:disabled)');
    await p.waitForTimeout(900);
    assert.deepEqual(errors, []);
    await context.close();
    console.log('ok', name);
  }
} finally {
  await browser.close();
  server.close();
}
