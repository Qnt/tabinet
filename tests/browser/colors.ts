// The color picker of the demo collection: palettes, sliders, both themes, and that everything is still there after a reload.
// node tests/browser/colors.ts [folder for screenshots]
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { openDemo } from './demo.ts';

const shots = process.argv[2],
  errors: string[] = [],
  { page, close } = await openDemo({ viewport: { width: 1200, height: 800 }, colorScheme: 'light' }, async page => {
    page.on('pageerror', e => errors.push(e.stack ?? e.message));
  });
try {
  const rest = () => page.waitForFunction('!window.hub.state.running', null, { timeout: 60_000 }),
    shoot = async (name: string) => {
      if (!shots) return;
      await page.waitForTimeout(500);
      await rest();
      await page.screenshot({ path: join(shots, `${name}.png`) });
    },
    ground = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor),
    wears = (color: string) =>
      page.waitForFunction(c => getComputedStyle(document.body).backgroundColor === c, color, { timeout: 30_000 }),
    panel = page.locator('#colors'),
    button = (name: string | RegExp) => panel.getByRole('button', { name }),
    open = async () => {
      await page.locator('#more').click();
      await page.locator('#files').getByRole('button', { name: 'Colors' }).click();
      await panel.waitFor();
    };
  await rest();
  await shoot('closed');
  await open();
  assert.equal(await ground(), 'rgb(213, 215, 205)', 'nothing changes before it is asked for');
  await shoot('herbarium');

  for (const [name, color] of [
    ['Pistachio', 'rgb(227, 224, 214)'],
    ['Museum drawer', 'rgb(205, 215, 221)'],
    ['Bubble gum', 'rgb(239, 214, 216)'],
    ['Stamp album', 'rgb(217, 223, 216)'],
  ]) {
    await button(name).click();
    await wears(color);
    await shoot(name);
  }
  if (shots)
    for (const theme of ['Light', 'Dark']) {
      await button(theme).click();
      for (const name of await panel.locator('.palettes button').evaluateAll(all => all.map(b => b.ariaLabel ?? ''))) {
        await panel.getByRole('button', { name, exact: true }).click();
        await shoot(`${name} ${theme.toLowerCase()}`);
      }
    }
  await button('Stamp album').click();
  await button('Dark').click();
  await wears('rgb(20, 35, 28)');

  // The code of a color, then a slider by the keyboard. Neither reaches the search nor the cards.
  await button('Background').click();
  await panel.getByLabel('Color code').fill('#102030');
  await wears('rgb(16, 32, 48)');
  await panel.getByLabel('Lightness').focus();
  for (let i = 0; i < 40; i++) await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => getComputedStyle(document.body).backgroundColor !== 'rgb(16, 32, 48)');
  await page.waitForTimeout(200); // the last press is shown in the next frame
  const mixed = await ground();
  assert.equal(await page.locator('#q').inputValue(), '');
  // The other theme and the other palettes stay as they were.
  await button('Light').click();
  await wears('rgb(217, 223, 216)');
  await button('Herbarium').click();
  await wears('rgb(213, 215, 205)');
  await button('Stamp album, changed').click();
  await button('Dark').click();
  await wears(mixed);

  await page.waitForTimeout(300);
  await page.reload();
  await page.waitForFunction(() => 'hub' in window);
  await wears(mixed);
  await open();
  await button('Reset').click();
  await wears('rgb(20, 35, 28)');
  assert.equal(await button('Reset').isDisabled(), true);
  await button('Close').focus();
  await page.keyboard.press('Escape');
  await panel.waitFor({ state: 'hidden' });

  // The themes work where nothing can be stored.
  await page.evaluate(() => {
    for (const name of ['getItem', 'setItem', 'removeItem'] as const)
      Storage.prototype[name] = () => {
        throw new Error('refused');
      };
  });
  await open();
  await button('Light').click();
  await wears('rgb(217, 223, 216)');
  await button('Dark').click();
  await wears('rgb(20, 35, 28)');
  // Less transparency is asked for: the title of a card stands on a solid ground in every palette.
  const calm = await page.context().newCDPSession(page);
  await calm.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }],
  });
  const titled = await page.evaluate(
    () => getComputedStyle(document.getElementById('title') as HTMLElement).backgroundColor,
  );
  assert.ok(!/0\.9|\/ /.test(titled), titled);
  await calm.detach();
  await button('Close').click();

  await page.setViewportSize({ width: 390, height: 780 });
  await open();
  await shoot('phone');
  assert.ok(await panel.evaluate(e => e.scrollWidth <= e.clientWidth), 'it fits into a narrow window');
  assert.deepEqual(errors, []);
  console.log('The colors work');
} finally {
  await close();
}
