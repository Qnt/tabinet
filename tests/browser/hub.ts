// The collection inside the built extension: real storage, changes, files, a second window, the way there from a site.
// Run after `bun run build`: node tests/browser/hub.ts [folder for screenshots]
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type Page } from 'playwright';
import type { Hub } from '../../src/hub/hub';

declare global {
  var hub: Hub;
}
const shots = process.argv[2],
  dir = mkdtempSync(join(tmpdir(), 'hub-'));
cpSync(new URL('../../.output/chrome-mv3', import.meta.url), dir, { recursive: true });
// A press on the toolbar can't be imitated, so only this copy gets access to every page.
const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
writeFileSync(join(dir, 'manifest.json'), JSON.stringify({ ...manifest, host_permissions: ['<all_urls>'] }));
const server = createServer((q, r) => {
  r.setHeader('content-type', 'text/html; charset=utf-8');
  r.end(`<!doctype html><title>Страница ${q.url}</title><style>body{margin:0;font:18px serif;background:#f4efe6}
  header{background:#234;color:#fff;padding:24px}p{padding:20px;width:50%}</style><header>Журнал</header><h1>Перевал</h1><p>Утром туман держится в долине.</p>`);
}).listen(0);
const site = `http://localhost:${(server.address() as AddressInfo).port}`;

const context = await chromium.launchPersistentContext('', {
  executablePath: process.env.CHROMIUM,
  channel: process.env.CHROMIUM ? undefined : 'chromium',
  headless: true,
  viewport: { width: 1200, height: 800 },
  args: [
    `--disable-extensions-except=${dir}`,
    `--load-extension=${dir}`,
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
  ],
});
const worker = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker')),
  address = worker.url().replace('background.js', 'hub.html'),
  errors: string[] = [];
function listen(p: Page) {
  p.on('pageerror', e => errors.push(e.stack || e.message));
  p.on('console', m => {
    if (m.type() === 'error' && !/GPU stall|GL Driver|favicon/.test(m.text() + m.location().url)) errors.push(m.text());
  });
}
context.on('page', listen);
const press = () =>
  worker.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    (chrome.commands.onCommand as unknown as { dispatch(command: string, t: unknown): void }).dispatch(
      'make-card',
      tab,
    );
  });
const step = (name: string) => console.log('ok', name);
const shoot = (p: Page, name: string) => (shots ? p.screenshot({ path: join(shots, `${name}.png`) }) : null);
const ready = (p: Page) => p.waitForFunction(() => globalThis.hub, null, { timeout: 30_000 });
/** Every card has its picture and nothing moves. */
const calm = (p: Page) =>
  p.waitForFunction(() => !hub.state.running && !hub.state.missing, null, { timeout: 60_000, polling: 200 });
const titles = (p: Page) => p.evaluate(() => hub.state.items.map(c => c.card.title));
const packs = (p: Page) =>
  p.evaluate(() => hub.state.spots.map(s => [s.pack.name, s.pack.list.length] as [string, number]));
const live = (p: Page) => p.waitForSelector('#room.live', { timeout: 30_000 });
const at = (p: Page, i: number) =>
  p.evaluate(i => {
    const { items, X } = hub.state,
      c = items[i];
    return [X[c.at], X[c.at + 1]] as const;
  }, i);
// Select the requested card directly even when a pack precedes it in keyboard order.
async function choose(p: Page, i: number) {
  await p.keyboard.down('Shift');
  await p.mouse.click(...(await at(p, i)));
  await p.keyboard.up('Shift');
  await p.locator('#discard').waitFor({ state: 'visible' });
}

try {
  const p = await context.newPage();
  await p.goto(address);
  await ready(p);
  assert.match((await p.locator('#empty').textContent()) || '', /Your cards will appear here/);
  step('an empty collection says what to do');

  const s = await context.newPage();
  const make = async (path: string) => {
    await s.goto(site + path);
    await press();
    await s.waitForFunction(
      () => {
        const root = document.getElementById('site-card-stage')?.shadowRoot;
        return root && !root.getElementById('tools')?.classList.contains('off');
      },
      null,
      { timeout: 40_000 },
    );
    await s.locator('#keep-it').click();
    await s.waitForSelector('#site-card-stage', { state: 'detached', timeout: 20000 });
  };
  await make('/one');
  await make('/two');
  await p.bringToFront();
  await p.waitForFunction(() => hub.state.items.length === 2, null, { timeout: 10_000 });
  await calm(p);
  assert.deepEqual(await titles(p), ['Страница /two', 'Страница /one']);
  await shoot(p, 'two');
  step('cards made on sites come to the open collection and get their pictures');

  await s.bringToFront();
  await s.keyboard.press('Escape');
  await s.goto(`${site}/one`);
  await press();
  await s.waitForSelector('#kept.on', { timeout: 40_000 });
  const before = context.pages().length;
  await s.locator('#to-hub').click();
  await live(p);
  assert.equal(context.pages().length, before);
  assert.equal(await p.evaluate(() => hub.state.open?.card.title), 'Страница /one');
  assert.equal(await p.evaluate(() => location.hash), '');
  step('"Show in collection" shows this card in the tab that is already there');

  await p.locator('#acts').click();
  await p.locator('#tune').click();
  await p.locator('#styles [data-id=board]').click();
  await p.locator('#c-name').fill('Перевал 7');
  await p.waitForTimeout(1500);
  await shoot(p, 'menu');
  await p.keyboard.press('Escape');
  await p.keyboard.press('Escape');
  await calm(p);
  // WebP encoding and IndexedDB writes may outlive the last painted frame.
  await p.waitForFunction(
    async () => {
      const db = await new Promise<IDBDatabase>(resolve => {
        const q = indexedDB.open('collection');
        q.onsuccess = () => resolve(q.result);
      });
      const pictures = db.transaction('pictures').objectStore('pictures').getAll();
      await new Promise(done => {
        pictures.onsuccess = done;
      });
      db.close();
      return hub.state.items.every(({ card }) =>
        pictures.result.some(p => p.page === card.page && p.changed === card.changed),
      );
    },
    null,
    { polling: 250 },
  );
  await p.reload();
  await ready(p);
  await calm(p);
  assert.ok(await p.evaluate(() => !hub.state.missing)); // pictures are kept too
  assert.deepEqual(
    await p.evaluate(() => {
      const { card } = hub.state.items[1].card;
      return [card.style, card.name];
    }),
    ['board', 'Перевал 7'],
  );
  step('a changed design and its picture are there after a reload');

  await calm(p);
  const [a, b] = [await at(p, 0), await at(p, 1)];
  await p.mouse.move(...a);
  await p.mouse.down();
  await p.mouse.move(a[0] + 20, a[1], { steps: 3 });
  await p.mouse.move(...b, { steps: 6 });
  await p.mouse.up();
  await p.waitForSelector('.rename');
  await p.keyboard.type('Горы');
  await p.keyboard.press('Enter');
  await p.waitForTimeout(400);
  await p.reload();
  await ready(p);
  assert.deepEqual(await packs(p), [['Горы', 2]]);
  step('a pack made by dragging is kept');

  await s.bringToFront();
  await make('/three');
  await p.bringToFront();
  await p.waitForFunction(() => hub.state.items.length === 3, null, { timeout: 10_000 });
  await calm(p);
  assert.deepEqual(await titles(p), ['Страница /three', 'Страница /two', 'Страница /one']);
  step('a new card stays out of the packs');

  await p.locator('#more').click();
  const [download] = await Promise.all([p.waitForEvent('download'), p.locator('#backup').click()]);
  assert.match(download.suggestedFilename(), /^tabinet-\d{4}-\d\d-\d\d\.json$/);
  const file = join(dir, 'backup.json');
  await download.saveAs(file);
  await calm(p);
  await choose(p, 0);
  await p.keyboard.press('Delete');
  await p.waitForTimeout(400);
  assert.equal((await titles(p)).length, 2);
  await p.click('#more');
  await p.click('#deleted');
  await p.locator('#gonecards button').first().click();
  await p.click('#binyes');
  await p.waitForTimeout(300);
  assert.equal((await titles(p)).length, 3);
  await calm(p);
  await choose(p, 0);
  await p.keyboard.press('Delete');
  await p.waitForTimeout(400);
  await p.reload();
  await ready(p);
  assert.equal((await titles(p)).length, 2);
  step('a deleted card can be brought back');
  // Everything goes, then comes back from the file.
  await p.evaluate(async () => {
    const q = indexedDB.open('collection');
    await new Promise(done => {
      q.onsuccess = done;
    });
    const t = q.result.transaction(['cards', 'groups', 'pictures'], 'readwrite');
    for (const n of ['cards', 'groups', 'pictures']) t.objectStore(n).clear();
    await new Promise(done => {
      t.oncomplete = done;
    });
    q.result.close();
  });
  await p.reload();
  await ready(p);
  assert.deepEqual(await titles(p), []);
  await p.locator('#file').setInputFiles(file);
  await p.waitForFunction(() => hub.state.items.length === 3);
  assert.deepEqual(await packs(p), [['Горы', 2]]);
  await calm(p);
  await shoot(p, 'loaded');
  await p.locator('#file').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
  await p.waitForFunction(() => /isn’t a collection file/.test(document.getElementById('toast')?.textContent || ''));
  step('the collection is saved to a file and comes back from it');

  const second = await context.newPage();
  await second.goto(address);
  await ready(second);
  await second.locator('#tabs button').last().waitFor();
  assert.deepEqual(await second.locator('#tabs button').allTextContents(), ['All', 'Sites', 'Months']);
  await second.close();

  // Many cards at once.
  const all = JSON.parse(readFileSync(file, 'utf8')),
    many = Array.from({ length: 500 }, (_, i) => ({
      ...all.cards[i % 3],
      page: `https://example.com/${i}`,
      title: `Карточка ${i}`,
      groups: [],
      made: Date.now() - i * 1e7,
    }));
  await p.bringToFront();
  await p.locator('#file').setInputFiles({
    name: 'many.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ ...all, cards: many })),
  });
  await p.waitForFunction(() => document.querySelector('#toast')?.textContent?.includes('450'));
  assert.equal(await p.evaluate(() => hub.state.items.length), 3);
  await p.locator('#file').setInputFiles({
    name: 'fits.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ ...all, cards: many.slice(0, 447) })),
  });
  await p.waitForFunction(() => hub.state.items.length === 450, null, { timeout: 30_000 });
  await p.waitForTimeout(3000);
  const drawn = 450 - (await p.evaluate(() => hub.state.missing));
  assert.ok(drawn > 3);
  await shoot(p, 'many');
  step(`500 rejected, 447 imported, ${drawn} drawn after 3 seconds`);
  assert.deepEqual(errors, []);
  step('no errors');
} catch (e) {
  console.log(errors);
  throw e;
} finally {
  await context.close();
  server.close();
}
