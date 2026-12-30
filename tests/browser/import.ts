// Importing bookmarks and making their cards from the sites, on the built collection page, opened as an ordinary web page with an invented `chrome`: the extension itself is not run.
// After `bun run build`: node tests/browser/import.ts [folder for screenshots]
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join } from 'node:path';
import { chromium } from 'playwright';
import type { Portrait } from '../../src/engine/types';
import type { Node } from '../../src/hub/bookmarks';
import type { Hub } from '../../src/hub/hub';
import type { Collection } from '../../src/store/cards';

const dist = new URL('../../.output/chrome-mv3/', import.meta.url).pathname,
  shots = process.argv[2],
  TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
/** Two different pictures of one pixel. */
const GLOBE = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR42mNoaGgAAAMEAYF1LgG8AAAAAElFTkSuQmCC',
    'base64',
  ),
  ICON = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR42mO4o6EBAAMQAS0Qc/Z2AAAAAElFTkSuQmCC',
    'base64',
  );
const server = createServer((q, r) => {
  const u = new URL(q.url || '/', 'http://localhost');
  // As Chrome does it: no type, and a globe for a page without an icon. Pages under /deep/ were never opened, their site was.
  if (u.pathname === '/_favicon/') {
    const page = u.searchParams.get('pageUrl') ?? '';
    return void r.end(/\.invalid\/|\/deep\/|bare\.example/.test(page) ? GLOBE : ICON);
  }
  try {
    r.setHeader('content-type', TYPES[extname(u.pathname)] ?? 'application/octet-stream');
    r.end(readFileSync(join(dist, u.pathname)));
  } catch {
    r.writeHead(404).end();
  }
}).listen(0);
const link = (url: string, title: string): Node => ({ url, title });
const many = Array.from({ length: 1990 }, (_, i) => link(`https://many${i % 90}.example/${i}`, `Page ${i} | Many`)),
  tree: Node[] = [
    {
      title: '',
      children: [
        {
          title: 'Bookmarks bar',
          children: [
            link('https://one.example/', 'One'),
            link('javascript:void 0', 'Not a page'),
            {
              title: 'Work',
              children: [
                link('https://one.example/', 'One again'),
                link('https://two.example/deep/page?utm_source=x', 'A long read - Two'),
                { title: 'Inner', children: [link('https://bare.example/', '')] },
              ],
            },
          ],
        },
        { title: 'Other bookmarks', children: [{ title: 'Many', children: many }] },
      ],
    },
  ];

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } }),
    errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text());
  });
  const sample = JSON.parse(
    readFileSync(new URL('../../playground/samples.json', import.meta.url), 'utf8'),
  )[0] as Portrait;
  await page.addInitScript(
    ([tree, sample]) => {
      /** The small window: its page, whether it is out of sight, everything that was done to it. */
      const small = { url: '', covered: false, open: false, slow: 60, log: [] as string[] },
        heard = { updated: new Set<(id: number, c: object) => void>(), removed: new Set<(id: number) => void>() },
        event = (set: Set<unknown>) => ({
          addListener: (f: unknown) => set.add(f),
          removeListener: (f: unknown) => set.delete(f),
        });
      const w = window as unknown as {
        allow: boolean;
        asked: number;
        chrome: unknown;
        small: typeof small;
        shut: () => void;
      };
      w.allow = false;
      w.asked = 0;
      w.small = small;
      w.shut = () => {
        small.open = false;
        for (const f of heard.removed) f(7);
      };
      w.chrome = {
        runtime: {
          getURL: (path: string) => location.origin + path,
        },
        permissions: {
          remove: async () => small.log.push('given back'),
          request: async () => {
            if (!navigator.userActivation.isActive)
              throw new Error('This function must be called during a user gesture');
            w.asked++;
            return w.allow;
          },
        },
        bookmarks: { getTree: async () => tree },
        windows: {
          onRemoved: event(heard.removed),
          getCurrent: async () => ({ left: 0, top: 0, width: 1280 }),
          create: async () => {
            small.open = true;
            small.log.push('opened');
            return { id: 7, tabs: [{ id: 70 }] };
          },
          update: async () => {
            small.covered = false;
          },
          remove: async () => {
            if (small.open) w.shut();
          },
        },
        tabs: {
          onUpdated: event(heard.updated),
          setZoom: async () => {},
          setZoomSettings: async () => {},
          get: async () => ({ url: small.url, favIconUrl: '' }),
          update: async (_: number, { url }: { url: string }) => {
            small.url = url;
            small.log.push(url);
            setTimeout(() => {
              for (const f of heard.updated) f(70, { status: 'complete' });
            });
          },
          captureVisibleTab: async () => {
            if (small.covered || !small.open) throw new Error('image readback failed');
            const cv = document.createElement('canvas');
            [cv.width, cv.height] = [500, 302];
            const x = cv.getContext('2d') as CanvasRenderingContext2D;
            x.fillStyle = '#0a7d3c';
            x.fillRect(0, 0, 500, 302);
            return cv.toDataURL('image/jpeg');
          },
        },
        scripting: {
          executeScript: async ({ func, files }: { func?: () => unknown; files?: string[] }) => {
            if (!small.open) throw new Error('No tab');
            const u = new URL(small.url || 'https://none.example/');
            if (files)
              return [
                {
                  result: {
                    portrait: { ...sample, name: 'From the page', title: 'Own title', url: u.href, host: u.host },
                  },
                },
              ];
            const code = String(func);
            if (!code.includes('contentType')) return [{ result: code.includes('hidden') ? small.covered : undefined }];
            await new Promise(done => setTimeout(done, small.slow));
            const status = u.host === 'two.example' ? 404 : 200;
            return [
              {
                result: {
                  old: false,
                  hidden: small.covered,
                  wide: 1250,
                  status,
                  type: 'text/html',
                  at: small.url,
                  title: '',
                  password: false,
                },
              },
            ];
          },
        },
      };
    },
    [tree, sample] as const,
  );
  await page.goto(`http://localhost:${(server.address() as AddressInfo).port}/hub.html`);
  await page.waitForFunction(() => 'hub' in window);
  const hub = <T>(fn: (hub: Hub) => T) => page.evaluate('(' + fn.toString() + ')(window.hub)') as Promise<T>,
    stored = () =>
      page.evaluate(
        () =>
          new Promise<Collection>(done => {
            const q = indexedDB.open('collection');
            q.onsuccess = () => {
              const t = q.result.transaction(['cards', 'groups']),
                cards = t.objectStore('cards').getAll(),
                groups = t.objectStore('groups').getAll();
              t.oncomplete = () => {
                q.result.close();
                done({ cards: cards.result, groups: groups.result });
              };
            };
          }),
      ),
    folder = (name: string) => page.locator('#folders button').filter({ has: page.getByText(name, { exact: true }) }),
    shoot = async (n: string) => {
      if (!shots) return;
      await page.waitForTimeout(500); // everything has come to rest
      await page.screenshot({ path: join(shots, `import-${n}.png`) });
    },
    said = (text: string) => page.locator('#toast', { hasText: text }).waitFor(),
    line = (text: string) => page.locator('#jobtext', { hasText: text }).waitFor(),
    dim = (to: string) =>
      page.waitForFunction(v => getComputedStyle(document.getElementById('dim') as Element).opacity === v, to, {
        timeout: 5000,
      });

  // An empty collection invites; a refusal is no dead end.
  await page.locator('#begin').waitFor();
  assert.equal(await page.locator('#empty').isVisible(), false);
  await shoot('1-empty');
  await page.click('#beginimport');
  await said('To import, allow access');
  assert.equal(await page.locator('#importer').isVisible(), false);
  await page.evaluate('window.allow = true');
  await page.click('#beginimport');
  await page.locator('#importer').waitFor();
  assert.equal(await page.evaluate('window.asked'), 2);
  assert.equal(await page.locator('#importyes').isDisabled(), true);
  await page.locator('#toast').waitFor({ state: 'hidden' }); // it would lie over the buttons
  await shoot('2-folders');
  await dim('1');

  // The keys belong to the sheet: nothing behind it hears them.
  await page.keyboard.press('Shift+Tab');
  assert.equal(await page.evaluate('document.activeElement.closest("#importer") !== null'), true);
  await page.keyboard.press('x');
  assert.equal(await page.locator('#q').inputValue(), '');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#importer').isVisible(), false);
  assert.equal(await page.evaluate('document.activeElement.id'), 'beginimport');

  // A folder with the ones in it. A page in two folders is one card, a page in the bar alone has no pack.
  await page.click('#beginimport');
  await folder('Bookmarks bar').click();
  assert.equal(await page.locator('#importyes').textContent(), 'Import 3 cards');
  assert.equal(await folder('Inner').getAttribute('aria-checked'), 'true');
  await folder('Inner').click();
  assert.equal(await folder('Bookmarks bar').getAttribute('aria-checked'), 'mixed');
  await folder('Inner').click();
  await page.click('#importyes');
  await line('3 cards have a temporary look');
  let now = await stored();
  assert.deepEqual(
    now.groups.sort((a, b) => b.made - a.made).map(g => g.name),
    ['Work', 'Inner'],
  );
  const of = (url: string) => {
    const c = now.cards.find(c => c.page === url);
    assert.ok(c, url);
    return c;
  };
  const two = of('https://two.example/deep/page'),
    red = `data:image/png;base64,${ICON.toString('base64')}`;
  assert.deepEqual([two.title, two.card.name, two.early], ['A long read', 'Two', true]);
  assert.equal(two.icon, red, 'the icon of the site stands in for a page that was never opened');
  assert.equal(of('https://bare.example/').icon, '', 'a globe is no icon');
  assert.equal(of('https://one.example/').groups.length, 1);
  await page.waitForFunction('window.hub.state.missing === 0', null, { timeout: 60_000 });
  await shoot('3-imported');

  // A look at the second step does not take the offer away.
  await page.click('#jobgo');
  await page.click('#remakeno');
  await line('3 cards have a temporary look');
  // From here on only one of the folders is there.
  await page.evaluate(async () => {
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
  await page.reload();
  await page.evaluate('window.allow = true');
  await page.click('#beginimport');
  await folder('Work').click();
  await page.click('#importyes');
  await line('3 cards have a temporary look');
  await page.reload();
  await page.waitForFunction(() => 'hub' in window && (window as unknown as { hub: Hub }).hub.state.items.length === 3);
  await page.evaluate('window.allow = true');
  const open = async () => {
    await page.click('#more');
    await page.click('#fromchrome');
    await page.locator('#importer').waitFor();
  };
  await open();
  await folder('Work').click();
  assert.equal(await page.locator('#importyes').textContent(), 'Nothing new to import');
  assert.equal(await page.locator('#importyes').isDisabled(), true);
  assert.equal(await folder('Work').locator('.many').textContent(), 'All in collection');

  // The second step. It is explained first, and a refusal leaves everything as it is.
  await page.keyboard.press('Escape');
  const small = <T>(fn: (small: { covered: boolean; open: boolean; slow: number; log: string[] }) => T) =>
      page.evaluate('(' + fn.toString() + ')(window.small)') as Promise<T>,
    remake = async () => {
      await page.click('#more');
      await page.click('#fromsites');
    };
  await remake();
  await page.locator('#remaker').waitFor();
  assert.match((await page.locator('#howlong').textContent()) ?? '', /About 20 seconds for 3 cards/);
  await shoot('4-explained');
  await dim('1');
  await page.mouse.click(1200, 60);
  await page.locator('#remaker').waitFor({ state: 'hidden' });
  await dim('0');
  await remake();
  await page.evaluate('window.allow = false');
  await page.click('#remakeyes');
  assert.equal(await small(s => s.open), false);
  // The window is covered at once: the work waits until it is shown.
  await page.evaluate('window.allow = true; window.small.covered = true');
  await remake();
  await page.click('#remakeyes');
  await line('Paused while the small window is hidden');
  await shoot('5-paused');
  assert.equal((await stored()).cards.filter(c => c.early).length, 3);
  await small(s => {
    s.slow = 600;
  });
  // The person puts the card in a pack at the very moment its new look is being stored.
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put,
      { items } = (window as unknown as { hub: Hub }).hub.state;
    IDBObjectStore.prototype.put = function (v, ...more) {
      if (v.page === 'https://one.example/' && v.card && !v.early) {
        IDBObjectStore.prototype.put = put;
        for (const c of items) if (c.card.page === v.page) c.card.groups = [...c.card.groups, 'just now'];
      }
      return put.call(this, v, ...more);
    };
  });
  await page.click('#jobgo');
  await line('Matching cards to their sites: 1 of 3');
  await shoot('6-working');
  await line('2 cards now match their sites. 1 page didn’t open.');
  now = await stored();
  const one = of('https://one.example/'),
    bare = of('https://bare.example/');
  assert.deepEqual(
    [one.card.name, one.title, one.early, one.portrait.url],
    ['From the page', 'One again', undefined, 'https://one.example/'],
  );
  assert.equal(bare.title, 'Own title', 'a title guessed from the address gives way');
  assert.ok(
    one.portrait.pix?.some(([c]) => /^#0[89ab]7[b-f]3[a-e]$/.test(c)),
    'the colors come from the photo',
  );
  assert.deepEqual(
    [of('https://two.example/deep/page').early, of('https://two.example/deep/page').card.name],
    [true, 'Two'],
  );
  assert.equal(one.groups.length, 1);
  assert.deepEqual(await small(s => [s.open, s.log.at(-1)]), [false, 'given back']);
  assert.equal(
    await hub(h =>
      h.state.items.some(c => c.card.page === 'https://one.example/' && c.card.groups.includes('just now')),
    ),
    true,
    'the pack is not forgotten',
  );
  await page.waitForFunction('window.hub.state.missing === 0');
  await shoot('7-made');
  // Again, now without the sheet; the person closes the window.
  await remake();
  await page.waitForFunction('window.small.open');
  assert.equal(await page.locator('#remaker').isVisible(), false);
  await page.locator('#fromsites').waitFor({ state: 'hidden', timeout: 2000 }); // the menu does not lie over the line
  await page.click('#more');
  assert.equal(await page.evaluate('document.activeElement.id'), 'backup', 'the keyboard is in the menu');
  await page.click('#more');
  await page.evaluate('window.shut()');
  await line('Stopped. 1 card still has a temporary look');
  await page.click('#jobclose');
  await small(s => {
    s.slow = 60;
  });

  // Two routes of one site are two cards. The second would load nothing, so the window is emptied in between.
  await page.evaluate(() => {
    const w = window as unknown as { chrome: { bookmarks: { getTree: () => unknown } }; before: () => unknown };
    w.before = w.chrome.bookmarks.getTree;
    const children = ['a?utm_source=x', 'a', 'b'].map(r => ({ url: `https://route.example/#/${r}`, title: '' }));
    w.chrome.bookmarks.getTree = async () => [
      { title: '', children: [{ title: 'Bookmarks bar', children: [{ title: 'Routes', children }] }] },
    ];
  });
  await open();
  await folder('Routes').click();
  await page.click('#importyes');
  await line('3 cards have a temporary look');
  await remake();
  await line('2 cards now match their sites');
  now = await stored();
  assert.deepEqual(
    ['a', 'b'].map(r => {
      const c = of(`https://route.example/#/${r}`);
      return [c.early, c.portrait.url];
    }),
    [
      [undefined, 'https://route.example/#/a'],
      [undefined, 'https://route.example/#/b'],
    ],
  );
  const visits = await small(s => s.log.filter(l => /route\.example|blank/.test(l)));
  assert.equal(visits.length, 3);
  assert.equal(visits[1], 'about:blank');
  await page.evaluate(() => {
    const w = window as unknown as { chrome: { bookmarks: { getTree: () => unknown } }; before: () => unknown };
    w.chrome.bookmarks.getTree = w.before;
  });

  // A large folder, then one that has no room left.
  await open();
  await folder('Many').click();
  const start = Date.now();
  await page.click('#importyes');
  await line('1,991 cards have a temporary look');
  console.log('1,990 cards in', Date.now() - start, 'ms');
  assert.equal(await hub(h => h.state.items.length), 1995);
  now = await stored();
  assert.equal(now.cards.length, 1995);
  assert.deepEqual(
    [of('https://many5.example/5').title, of('https://many5.example/5').card.name],
    ['Page 5 | Many', 'Many5'],
  );
  await shoot('4-many');
  await page.evaluate(() => {
    const all = Array.from({ length: 30 }, (_, i) => ({ url: `https://more.example/${i}`, title: `More ${i}` }));
    (window as unknown as { chrome: { bookmarks: { getTree: () => unknown } } }).chrome.bookmarks.getTree =
      async () => [{ title: '', children: [{ title: 'Bookmarks bar', children: all }] }];
  });
  await open();
  await page.click('#every');
  assert.match((await page.locator('#noroom').textContent()) ?? '', /room for 5 more cards\./);
  assert.equal(await page.locator('#importyes').isDisabled(), true);
  await shoot('5-no-room');
  // There was room when the folder was chosen, but another tab has taken some of it.
  await page.mouse.click(20, 20);
  await page.locator('#importer').waitFor({ state: 'hidden' });
  await page.evaluate(() => {
    const all = Array.from({ length: 5 }, (_, i) => ({ url: `https://more.example/${i}`, title: `More ${i}` }));
    (window as unknown as { chrome: { bookmarks: { getTree: () => unknown } } }).chrome.bookmarks.getTree =
      async () => [{ title: '', children: [{ title: 'Bookmarks bar', children: all }] }];
  });
  await open();
  await page.click('#every');
  assert.equal(await page.locator('#importyes').textContent(), 'Import 5 cards');
  await page.evaluate(
    card =>
      new Promise<void>(done => {
        const q = indexedDB.open('collection');
        q.onsuccess = () => {
          const t = q.result.transaction('cards', 'readwrite');
          t.objectStore('cards').put(card);
          t.oncomplete = () => {
            q.result.close();
            done();
          };
        };
      }),
    { ...now.cards[0], page: 'https://other-tab.example/' },
  );
  await page.click('#importyes');
  await page.locator('#noroom', { hasText: 'room for 4 more cards.' }).waitFor();
  assert.equal(await page.locator('#importyes').isDisabled(), true);
  assert.equal((await stored()).cards.length, 1996, 'nothing was added');
  await page.mouse.click(20, 20);
  await page.locator('#importer').waitFor({ state: 'hidden' });
  assert.deepEqual(errors, []);
  console.log('ok');
} finally {
  await browser.close();
  server.close();
}
