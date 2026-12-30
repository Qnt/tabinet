// Two signed-out extension profiles. Relay Chrome Sync records explicitly, never use a personal account.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { chromium, type Page } from 'playwright';
import { cards, groups } from '../../playground/compact/fixtures';

const dir = resolve('.output/chrome-mv3');
async function open() {
  const context = await chromium.launchPersistentContext('', {
    executablePath: process.env.CHROMIUM,
    channel: process.env.CHROMIUM ? undefined : 'chromium',
    headless: true,
    args: [
      `--disable-extensions-except=${dir}`,
      `--load-extension=${dir}`,
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
    ],
  });
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  const page = await context.newPage();
  page.on('pageerror', e => console.error(e.message));
  await page.goto(new URL('hub.html', worker.url()).href);
  await page.waitForFunction(() => Reflect.has(window, 'hub'));
  page.setDefaultTimeout(18000);
  return page;
}
async function load(p: Page, list: typeof cards) {
  await p.locator('#file').setInputFiles({
    name: 'collection.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ kind: 'site-cards', version: 1, cards: list, groups })),
  });
}
async function count(p: Page, n: number) {
  await p.waitForFunction(expected => Reflect.get(window, 'hub').state.items.length === expected, n);
}
async function toggle(p: Page) {
  await p.locator('#more').click();
  await p.locator('#cloud').click();
  await p.locator('#cloud-toggle').click();
  await p.locator('#cloud-close').click();
}
const read = (p: Page) => p.evaluate(() => chrome.storage.sync.get(null));
async function relay(from: Page, to: Page) {
  const data = await read(from);
  await to.evaluate(values => chrome.storage.sync.set(values), data);
  assert.deepEqual((await read(to))['collection.head'], data['collection.head']);
}
async function synced(p: Page, n: number) {
  await p.waitForFunction(n => document.querySelector('#cloud-status')?.textContent?.includes('· ' + n + ' of 450'), n);
}
const a = await open(),
  b = await open();
try {
  await load(a, cards.slice(0, 4));
  await count(a, 4);
  assert.deepEqual(await read(a), {});
  await toggle(a);
  await synced(a, 4);
  console.log('Initial upload', await a.evaluate(() => chrome.storage.sync.getBytesInUse(null)));
  await load(b, cards.slice(4, 5));
  await count(b, 1);
  await relay(a, b);
  await toggle(b);
  await synced(b, 5);
  await count(b, 5);
  await relay(b, a);
  await synced(a, 5);
  await count(a, 5);
  console.log('Collections merged');
  const prior = (await read(a))['collection.head'] as { digest: string };
  await load(a, [{ ...cards[0], note: 'Edited on A', noted: Date.now() }]);
  for (let i = 0; i < 100 && ((await read(a))['collection.head'] as { digest: string }).digest === prior.digest; i++)
    await a.waitForTimeout(100);
  assert.notDeepEqual((await read(a))['collection.head'], prior);
  console.log('Relaying edit');
  await relay(a, b);
  await b.waitForFunction(() =>
    Reflect.get(window, 'hub').state.items.some((x: { card: { note?: string } }) => x.card.note === 'Edited on A'),
  );
  console.log('Local note sent and received');
  const older = await read(a);
  await b.evaluate(async () => {
    const db = await new Promise<IDBDatabase>(resolve => {
      const q = indexedDB.open('collection');
      q.onsuccess = () => resolve(q.result);
    });
    const t = db.transaction('cards', 'readwrite');
    t.objectStore('cards').clear();
    await new Promise<void>(ok => {
      t.oncomplete = () => ok();
    });
    db.close();
    await chrome.runtime.sendMessage({ kind: 'collection-changed' }).catch(() => {});
  });
  await b.reload();
  await b.waitForFunction(() => Reflect.has(window, 'hub'));
  await count(b, 0);
  await synced(b, 0);
  await relay(b, a);
  await count(a, 0);
  await synced(a, 0);
  console.log('Deletion propagated');
  const deleted = await read(a);
  await a.evaluate(values => chrome.storage.sync.set(values), older);
  for (let i = 0; i < 100 && (await read(a))['snapshot.4.0'] !== deleted['snapshot.4.0']; i++)
    await a.waitForTimeout(100);
  assert.equal((await read(a))['snapshot.4.0'], deleted['snapshot.4.0']);
  await count(a, 0);
  console.log('Late revision did not resurrect deleted cards');
  await toggle(b);
  await b.waitForFunction(() => document.querySelector('#cloud-status')?.textContent === 'Off on this device');
  await load(b, cards.slice(0, 451));
  await b.waitForFunction(() => document.querySelector('#toast')?.textContent?.includes('450'));
  await count(b, 0);
  console.log('451 rejected atomically');
  await load(a, cards.slice(0, 450));
  await count(a, 450);
  await synced(a, 450);
  console.log('450 stored', await a.evaluate(() => chrome.storage.sync.getBytesInUse(null)));
  await load(a, [cards[450]]);
  await a.waitForFunction(() => document.querySelector('#toast')?.textContent?.includes('450'));
  await count(a, 450);
  await relay(a, b);
  assert.equal(await b.evaluate(async () => (await chrome.storage.local.get('syncEnabled')).syncEnabled), false);
  await count(b, 0);
  console.log('Disabled device stays local');
  // Deliver an incomplete snapshot before the final chunk arrives.
  await b.evaluate(() => chrome.storage.sync.remove('snapshot.4.1'));
  await toggle(b);
  await b.waitForFunction(() => document.querySelector('#cloud-status')?.textContent?.startsWith('Sync paused'));
  await count(b, 0);
  await relay(a, b);
  await synced(b, 450);
  await count(b, 450);
  console.log('Incomplete snapshot deferred until all 450 cards arrived');
  const saved = await read(a);
  await load(
    a,
    cards.slice(0, 450).map(c => ({
      ...c,
      note: Array.from({ length: 5 }, () => crypto.randomUUID()).join(''),
      noted: Date.now() + 1000,
    })),
  );
  await a.waitForFunction(() => document.querySelector('#cloud-status')?.textContent?.includes('exceeds 100 KB'));
  await count(a, 450);
  assert.deepEqual(await read(a), saved);
  console.log('Oversize edit kept locally, prior cloud snapshot intact');
} catch (error) {
  for (const p of [a, b])
    console.log(
      await p.evaluate(async () => ({
        head: (await chrome.storage.sync.get('collection.head'))['collection.head'],
        notes: Reflect.get(window, 'hub')
          .state.items.slice(0, 5)
          .map(x => x.card.note?.slice(0, 20)),
        status: await chrome.storage.local.get(['syncStatus', 'syncEnabled']),
        toast: document.querySelector('#toast')?.textContent,
        n: Reflect.get(window, 'hub').state.items.length,
      })),
    );
  throw error;
} finally {
  await Promise.all([a.context().close(), b.context().close()]);
}
