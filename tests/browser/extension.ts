// The built extension in a real browser: one card per page, storage, closing, nothing left behind on the page.
// Run after `bun run build`: node tests/browser/extension.ts [folder for screenshots]
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import type { SavedCard } from '../../src/store/cards';

interface Heard {
  keys: number;
  was: string;
}
const shots = process.argv[2],
  dir = mkdtempSync(join(tmpdir(), 'tabstamp-'));
cpSync(new URL('../../.output/chrome-mv3', import.meta.url), dir, { recursive: true });
// A press on the toolbar can't be imitated, so only this copy gets access to every page.
const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
writeFileSync(join(dir, 'manifest.json'), JSON.stringify({ ...manifest, host_permissions: ['<all_urls>'] }));

const DOT = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
const page = (path: string) => `<!doctype html><title>Страница ${path}</title><link rel="icon" href="/icon.png">
<style>body{margin:0;font:16px sans-serif;background:#f4efe6}header{background:#234;color:#fff;padding:20px}main{padding:30px;display:grid;grid-template-columns:1fr 1fr;gap:30px}
.pic{height:260px;background:linear-gradient(#e63,#fa4);background-image:url(/icon.png)}button{background:#e63;color:#fff;border:0;padding:12px 20px}</style>
<header>Горный журнал</header><main><div><h1>Дорога через перевал ${path}</h1><p>Утром туман держится в долине, и тропа видна только до первого поворота. Дальше идут по звуку воды.</p><button>Читать</button></div><img src="/icon.png" width="420" height="260"></main>`;
const server = createServer((q, r) => {
  if (q.url === '/icon.png') return r.setHeader('content-type', 'image/png').end(DOT);
  r.setHeader('content-type', 'text/html; charset=utf-8');
  r.setHeader(
    'content-security-policy',
    "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; require-trusted-types-for 'script'",
  );
  r.end(page((q.url || '').split('?')[0]));
}).listen(0);
const site = `http://localhost:${(server.address() as AddressInfo).port}`;

const context = await chromium.launchPersistentContext('', {
  executablePath: process.env.CHROMIUM,
  channel: process.env.CHROMIUM ? undefined : 'chromium',
  headless: true,
  viewport: { width: 1000, height: 640 },
  args: [
    `--disable-extensions-except=${dir}`,
    `--load-extension=${dir}`,
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
  ],
});
const worker = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker'));
const p = await context.newPage(),
  errors: string[] = [];
p.on('pageerror', e => errors.push(e.message));
p.on('console', m => {
  if (m.type() === 'error' && !/GPU stall|GL Driver/.test(m.text())) errors.push(m.text());
});
worker.on('console', m => errors.push(`worker: ${m.text()}`));

// What the window under the icon asks of the background.
const press = () =>
  worker.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true }),
      heard = chrome.runtime.onMessage as unknown as {
        dispatch(m: unknown, s: unknown, a: (v: unknown) => void): void;
      };
    heard.dispatch({ kind: 'make', tab: tab.id }, { id: chrome.runtime.id }, () => {});
  });
/** The keys of Save page. Gives what the icon says then. */
const savePage = () =>
  worker.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true }),
      tabId = tab.id as number,
      heard = chrome.commands.onCommand as unknown as { dispatch(command: string, tab: chrome.tabs.Tab): void };
    heard.dispatch('save-page', tab);
    for (let i = 0; i < 100; i++) {
      const text = await chrome.action.getBadgeText({ tabId });
      if (text) {
        await new Promise(done => setTimeout(done, 1500)); // it goes by itself
        return [text, await chrome.action.getBadgeText({ tabId })];
      }
      await new Promise(done => setTimeout(done, 50));
    }
    return [];
  });
const cards = () =>
  worker.evaluate(async () => {
    const known = await indexedDB.databases(); // opening it here first would make it without its table
    if (!known.some(d => d.name === 'collection')) return [];
    return new Promise<SavedCard[]>((done, fail) => {
      const q = indexedDB.open('collection');
      q.onerror = () => fail(q.error);
      q.onsuccess = () => {
        const all = q.result.transaction('cards').objectStore('cards').getAll();
        all.onsuccess = () => {
          q.result.close();
          done(all.result);
        };
      };
    });
  });
const opened = async () => {
  await press();
  await p.waitForSelector('#site-card-stage', { state: 'attached', timeout: 20_000 });
  await p.waitForFunction(
    () => !document.getElementById('site-card-stage')?.shadowRoot?.getElementById('tools')?.classList.contains('off'),
    null,
    { timeout: 40_000 },
  );
};
const agree = () => p.locator('#keep-it').click();
const gone = () => p.waitForFunction(() => !document.getElementById('site-card-stage'), null, { timeout: 20_000 });
const shoot = (name: string) => (shots ? p.screenshot({ path: join(shots, `${name}.png`) }) : null);
const step = (name: string) => console.log('ok', name);

try {
  await p.goto(`${site}/one?utm_source=mail#top`);
  await p.evaluate(() => {
    Object.assign(window, { keys: 0, was: document.documentElement.outerHTML });
    addEventListener('keydown', () => (window as unknown as Heard).keys++);
  });
  assert.equal((await cards()).length, 0);
  await opened();
  await shoot('card');
  assert.equal((await cards()).length, 0);
  await p.mouse.click(5, 320);
  await p.keyboard.press('Escape');
  await gone();
  assert.equal((await cards()).length, 0);
  step('a new card is not kept without a yes');

  await opened();
  await p.locator('#memo').fill('A note');
  await agree();
  await gone();
  let all = await cards();
  assert.equal(all.length, 1);
  assert.equal(all[0].page, `${site}/one`);
  assert.equal(all[0].site, 'localhost');
  assert.equal(all[0].card.edge, 'own');
  assert.deepEqual(all[0].groups, []);
  assert.equal(all[0].note, 'A note');
  assert.ok(Date.now() - all[0].made < 60_000);
  step('a yes keeps the card by the address of the page');

  await opened();

  await p.mouse.move(500, 320);
  await p.locator('#tune').click();
  await p.locator('#c-name').fill('');
  await p.keyboard.type('Перевал 7');
  await p.locator('#styles [data-id=board]').click();
  await p.waitForTimeout(2500);
  await shoot('menu');
  assert.equal(await p.evaluate(() => (window as unknown as Heard).keys), 0);
  step('the page does not hear what is typed in the menu');

  await p.keyboard.press('Escape');
  assert.ok(await p.locator('#panel').isHidden());
  await p.keyboard.press('Escape');
  await gone();
  assert.ok(await p.evaluate(() => document.documentElement.outerHTML === (window as unknown as Heard).was));
  step('Escape closes the menu, then the card; the page is as it was');

  all = await cards();
  const [first] = all;
  assert.equal(all.length, 1);
  assert.equal(first.card.name, 'Перевал 7');
  assert.equal(first.card.style, 'board');
  assert.match(first.icon, /^data:image\/png;base64,/);
  assert.ok(first.changed > first.made);
  step('changes and the icon of the site are kept with the same card');

  await p.goto(`${site}/one#another-place`);
  await p.reload();
  await opened();
  await press();
  await gone();
  all = await cards();
  assert.equal(all.length, 1);
  assert.deepEqual(all[0].card, first.card);
  assert.equal(all[0].made, first.made);
  step('the same page shows its old card; a second press closes it');

  // The page has changed since. Its card has not, until the person shuffles it.
  await p.evaluate(() => {
    document.title = 'Другой заголовок';
    document.body.style.background = '#123';
  });
  await opened();
  await p.waitForSelector('#kept.on');
  assert.match((await p.locator('#since').textContent()) || '', /^Added to your collection today$/);
  assert.ok(await p.locator('#to-hub').isVisible());
  await shoot('kept');
  await press();
  await gone();
  assert.deepEqual(await cards(), all);
  step('looking at a stored card changes nothing');

  await opened();
  await p.locator('#roll').focus();
  await p.keyboard.press('Enter');
  await p.waitForTimeout(1500);
  await press();
  await gone();
  all = await cards();
  assert.equal(all.length, 1);
  assert.notEqual(all[0].card.seed, first.card.seed);
  assert.equal(all[0].card.name, first.card.name); // written by hand
  assert.equal(all[0].made, first.made);
  assert.equal(all[0].icon, first.icon);
  assert.equal(all[0].title, 'Другой заголовок');
  assert.notDeepEqual(all[0].portrait.pix, first.portrait.pix);
  step('Shuffle remakes a stored card from the page as it is now');

  await p.goto(`${site}/two`);
  await opened();
  await agree();
  await gone();
  all = await cards();
  assert.deepEqual(all.map(c => c.page).sort(), [`${site}/one`, `${site}/two`]);
  assert.deepEqual([...new Set(all.map(c => c.site))], ['localhost']);
  step('another page of the site gets a card of its own');

  await p.goto(`${site}/three`);
  assert.deepEqual(await savePage(), ['+1', '']);
  assert.equal(await p.locator('#site-card-stage').count(), 0);
  all = await cards();
  assert.equal(all.length, 3);
  const quiet = all.find(c => c.page === `${site}/three`);
  assert.ok(quiet?.portrait.pix?.length);
  assert.deepEqual(await savePage(), ['✓', '']);
  assert.deepEqual(await cards(), all);
  step('a page is kept without showing its card, and only once');

  await opened();
  for (const height of [660, 700, 640]) {
    await p.setViewportSize({ width: 1000, height });
    await p.waitForTimeout(300);
    assert.equal(await p.locator('#site-card-stage').count(), 1);
  }
  await press();
  await gone();
  step('the card stays when the window changes its size');

  for (let i = 0; i < 12; i++) {
    await press();
    await p.waitForSelector('#site-card-stage', { state: 'attached' });
    await p.setViewportSize({ width: 999 - (i % 2), height: 640 });
    await press();
    await gone();
    await p.waitForTimeout(550); // the browser takes no more than two screenshots a second
  }
  assert.equal((await cards()).length, 3);
  step('twelve quick openings leave nothing behind');
  assert.deepEqual(errors, []);
  step('no errors in the page or in the worker');
} catch (e) {
  console.log(errors);
  throw e;
} finally {
  await context.close();
  server.close();
}
