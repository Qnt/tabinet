// The theme of the demo collection: the row in the menu, the choice is kept, the system is followed.
// node tests/browser/theme.ts [folder for screenshots]
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { openDemo } from './demo.ts';

const shots = process.argv[2],
  errors: string[] = [],
  { page, close } = await openDemo({ viewport: { width: 960, height: 600 }, colorScheme: 'light' }, async page => {
    page.on('pageerror', e => errors.push(e.stack ?? e.message));
  });
try {
  const rest = () => page.waitForFunction('!window.hub.state.running', null, { timeout: 60_000 }),
    look = () =>
      page.evaluate(() => ({
        kept: localStorage.getItem('theme'),
        dark: getComputedStyle(document.body).backgroundColor === 'rgb(30, 32, 24)',
        pressed: document.querySelector('#themes [aria-pressed="true"]')?.textContent,
      })),
    wears = (dark: boolean) =>
      page.waitForFunction(d => (getComputedStyle(document.body).backgroundColor === 'rgb(30, 32, 24)') === d, dark),
    open = (on: boolean) => page.waitForFunction(o => (document.getElementById('files')?.hidden === false) === o, on),
    focus = () => page.evaluate(() => document.activeElement?.id || document.activeElement?.textContent),
    kind = (name: string) => page.locator('#themes').getByRole('button', { name }),
    shoot = async (name: string) => {
      if (!shots) return;
      await page.waitForTimeout(400);
      await rest();
      await page.screenshot({ path: join(shots, `${name}.png`) });
    };
  await rest();
  await shoot('bar');

  await page.locator('#more').click();
  await shoot('themes');
  await open(true);
  assert.deepEqual(await look(), { kept: null, dark: false, pressed: 'System' });
  await kind('Dark').click();
  await wears(true);
  assert.deepEqual(await look(), { kept: 'dark', dark: true, pressed: 'Dark' });
  await shoot('dark');
  // Presses while one theme still fades into the other are not lost.
  await kind('Light').click();
  await page.waitForTimeout(60);
  await kind('Dark').click();
  await page.waitForTimeout(60);
  await kind('Light').click();
  await wears(false);
  await page.waitForTimeout(400);
  assert.deepEqual(await look(), { kept: 'light', dark: false, pressed: 'Light' });

  // The system is followed only when it was chosen.
  await page.emulateMedia({ colorScheme: 'dark' });
  assert.equal((await look()).dark, false);
  await kind('System').click();
  await wears(true);
  assert.deepEqual(await look(), { kept: null, dark: true, pressed: 'System' });
  await page.emulateMedia({ colorScheme: 'light' });
  await wears(false);

  // Ways back: the button, a press beside it, Escape, and a letter, which goes to the search.
  await page.locator('#more').click();
  await open(false);
  await page.locator('#more').click();
  await page.mouse.click(930, 300);
  await open(false);
  await page.locator('#more').focus();
  await page.keyboard.press('Enter');
  await kind('Dark').focus();
  await page.keyboard.press('Enter');
  assert.deepEqual(await look(), { kept: 'dark', dark: true, pressed: 'Dark' });
  await page.keyboard.press('Escape');
  assert.equal(await focus(), 'more');
  await page.keyboard.press('Enter');
  await page.keyboard.type('wi');
  assert.equal(await focus(), 'q');
  assert.equal(await page.locator('#q').inputValue(), 'wi');
  await open(false);
  await page.keyboard.press('Escape');

  // It is still there after a reload, and another window of the collection follows.
  await page.reload();
  await page.waitForFunction(() => 'hub' in window);
  assert.equal((await look()).dark, true);
  await page.evaluate(() => {
    const other = document.createElement('iframe'); // a window of the same place, for which this one hears `storage`
    document.body.append(other);
    other.contentWindow?.localStorage.setItem('theme', 'light');
    other.remove();
  });
  await wears(false);
  // The menu opens with its mark in place, though the theme was changed while it was shut.
  const marked = await page.evaluate(() => {
    document.getElementById('more')?.click();
    const mark = document.getElementById('worn') as HTMLElement,
      on = document.querySelector('#themes [aria-pressed="true"]') as HTMLElement;
    return {
      on: on.textContent,
      left: getComputedStyle(mark).clipPath.split(' ').at(-3),
      at: `${on.offsetLeft + 3}px`,
    };
  });
  assert.equal(marked.on, 'Light');
  assert.equal(marked.left, marked.at);
  await page.keyboard.press('Escape');

  // A narrow window, also with larger letters.
  for (const [width, zoom] of [
    [360, 1],
    [360, 1.3],
    [360, 1.5],
    [320, 1],
    [250, 1], // a page made twice as large
  ]) {
    await page.setViewportSize({ width, height: 700 });
    await page.addStyleTag({
      content: `.seg button, #on span, .list button { font-size: ${15 * zoom}px } .seg button, #on span { font-size: calc(${15 * zoom}px * var(--fit, 1)) !important } #themes button { font-size: calc(${14 * zoom}px * var(--fit, 1)) !important }`,
    });
    await page.waitForTimeout(300);
    await shoot(`narrow-${width}-${zoom}-bar`);
    await page.locator('#more').click();
    await open(true);
    await page.waitForTimeout(300);

    assert.ok(
      await page.evaluate(() => {
        const row = document.getElementById('themes') as HTMLElement,
          bar = (document.getElementById('files') as HTMLElement).getBoundingClientRect();
        return (
          Number.parseFloat(getComputedStyle(row.children[1]).fontSize) >= 13 &&
          row.scrollWidth <= row.clientWidth &&
          bar.left >= 9 &&
          bar.right <= innerWidth - 9
        );
      }),
      `the themes fit into ${width}px at ${zoom}`,
    );
    await shoot(`narrow-${width}-${zoom}`);
    await page.keyboard.press('Escape');
  }
  // Without a choice of its own the page keeps the theme that was given to it from around.
  await page.evaluate(() => localStorage.clear());
  await page.route('**/*', async route => {
    if (route.request().resourceType() !== 'document') return route.fallback();
    const answer = await route.fetch();
    await route.fulfill({
      response: answer,
      body: (await answer.text()).replace('<html', '<html data-theme="dark"'),
    });
  });
  await page.reload();
  await page.waitForFunction(() => 'hub' in window);
  assert.equal((await look()).dark, true, 'the theme given from around');
  assert.deepEqual(errors, []);
  console.log('The theme works');
} finally {
  await close();
}
