// The card without a site, as the hub shows it: node tests/browser/bare.ts [folder for screenshots]
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import type { Lab } from '../../playground/bare';

const shots = process.argv[2],
  server = await createServer({
    configFile: new URL('../../playground/vite.config.ts', import.meta.url).pathname,
    logLevel: 'error',
  });
await server.listen(5199);
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
try {
  const p = await browser.newPage({ viewport: { width: 1200, height: 740 } }),
    errors: string[] = [];
  p.on('pageerror', e => errors.push(e.message));
  p.on('console', m => {
    if (m.type() === 'error' && !/GPU stall|GL Driver|Failed to load resource/.test(m.text())) errors.push(m.text());
  });
  await p.goto('http://localhost:5199/bare.html');
  await p.waitForFunction(() => 'lab' in window);
  const lab = <T>(fn: (l: Lab) => T) => p.evaluate(`(${fn.toString()})(window.lab)`) as Promise<Awaited<T>>;
  const shoot = (n: string) => (shots ? p.screenshot({ path: join(shots, `bare-${n}.png`) }) : null);
  const under = (await p.screenshot()).toString('base64');

  const spot = await lab(l => l.view.spot());
  assert.ok(spot.w > 200 && Math.abs(spot.x + spot.w / 2 - 600) < 1);
  assert.equal(await lab(l => l.pick(1)), true);
  await shoot('card');
  assert.deepEqual(await lab(l => l.view.spot()), spot);
  assert.notEqual((await p.screenshot()).toString('base64'), under);
  assert.equal(await p.locator('#kept.on').count(), 0);

  // A press is answered by the card and by nothing else.
  await p.mouse.move(600, 370);
  await p.waitForTimeout(3000);
  await shoot('still');
  const still = (await p.screenshot()).toString('base64'),
    told = (await lab(l => l.log)).length;
  await p.mouse.down();
  await p.waitForTimeout(600);
  await shoot('pressed');
  assert.notEqual((await p.screenshot()).toString('base64'), still, 'the card answers a press');
  await p.mouse.up();
  await p.waitForTimeout(6000);
  await shoot('released');
  const after = (await p.screenshot()).toString('base64');
  await p.waitForTimeout(400);
  assert.equal((await p.screenshot()).toString('base64'), after, 'and comes to rest');
  assert.equal((await lab(l => l.log)).length, told);

  await p.locator('#bin').click();
  await p.locator('#tune').click();
  await p.waitForTimeout(600);
  await shoot('menu');
  await p.keyboard.press('Escape');
  await p.keyboard.press('Escape');
  assert.deepEqual((await lab(l => l.log)).slice(-3), ['card', 'page', 'closed']);
  assert.ok((await lab(l => l.log)).includes('bin'));
  await p.mouse.move(5, 5);
  await p.waitForTimeout(400);
  assert.equal((await p.screenshot()).toString('base64'), under, 'nothing is left on the canvas');

  // The last one asked for wins, also over one that is still being prepared.
  assert.deepEqual(await lab(l => Promise.all([l.pick(2), l.pick(3), l.pick(4)])), [false, false, true]);
  await shoot('last');
  assert.deepEqual(await lab(l => [l.pick(0), l.view.clear()].length), 2);
  await p.waitForTimeout(1500);
  assert.equal(await lab(l => l.view.mode), 'page');
  assert.equal((await p.screenshot()).toString('base64'), under);

  assert.equal(await lab(l => l.pick(5)), true);
  // Many quick presses, the menu and the way back: nothing gets lost or stuck.
  await p.mouse.move(600, 370);
  await p.locator('#roll').hover();
  for (let i = 0; i < 7; i++) {
    await p.locator('#roll').click();
    await p.waitForTimeout(i * 90);
  }
  await p.locator('#tune').click();
  for (const id of ['insert', 'water', 'receipt', 'insert', 'board']) {
    await p.locator(`#styles [data-id=${id}]`).click();
    await p.waitForTimeout(350);
  }
  await shoot('quick');
  while (await p.locator('#undo').isEnabled()) await p.locator('#undo').click();
  await p.locator('#close').click();
  assert.equal(await lab(l => JSON.stringify(l.cards[5].card)), JSON.stringify(await lab(l => l.first)));
  await p.waitForTimeout(3000);
  await shoot('undone'); // the same card as at first
  await p.setViewportSize({ width: 390, height: 800 });
  await lab(l => l.view.resize());
  await p.waitForTimeout(1500);
  await shoot('phone');
  await p.mouse.click(10, 10);
  assert.equal((await lab(l => l.log)).at(-1), 'closed');
  assert.deepEqual(errors, []);
  console.log('ok bare');
} finally {
  await browser.close();
  await server.close();
}
