// The icon and the pictures for the Chrome Web Store, from the demo collection without the extension: bun run store:draw
// The store wants exact sizes and no transparency, so everything is drawn twice as large and made smaller.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium, type Page } from 'playwright';
import deck from '../playground/hub/deck.json' with { type: 'json' };
import type { Hub } from '../src/hub/hub';
import { NAME } from '../src/name.ts';
import { openDemo } from '../tests/browser/demo.ts';

const at = (path: string) => new URL(path, import.meta.url),
  address = (type: string, data: Buffer) => `data:${type};base64,${data.toString('base64')}`,
  svg = (name: string) => address('image/svg+xml', readFileSync(at(`./${name}.svg`))),
  [W, H] = [1280, 800];
// Reference works, public institutions and open source only: no brands, no people.
const SHOWN = [
  0, 2, 8, 16, 14, 33, 4, 37, 1, 34, 21, 9, 47, 26, 13, 5, 15, 45, 48, 36, 30, 38, 41, 3, 25, 31, 32, 40, 28, 24, 43,
  42, 6, 18, 29, 35, 39, 27,
];
const PACKS: [string, number[]][] = [
  ['Trip to Japan', [16, 2, 1]],
  ['Museums', [33, 0, 36, 30, 31]],
  ['Space', [8, 21, 38]],
  ['Learn to code', [3, 25, 47, 42, 6]],
  ['Read tonight', [26, 24, 27, 29]],
];
const NOTE = 'Fold the crane from the second diagram first, it is the easy one.';

mkdirSync(at('./images/'), { recursive: true });
mkdirSync(at('../public/icon/'), { recursive: true });
type Shown = Window & { hub: Hub };

async function smaller(page: Page, data: Buffer, w: number, h: number, type = 'image/png') {
  const text = await page.evaluate(
    async ([src, w, h, type]) => {
      const i = new Image();
      i.src = src;
      await i.decode();
      const c = document.createElement('canvas');
      [c.width, c.height] = [w, h];
      const x = c.getContext('2d');
      if (!x) throw new Error('2d');
      x.imageSmoothingQuality = 'high';
      x.drawImage(i, 0, 0, w, h);
      return c.toDataURL(type, 0.95).split(',')[1];
    },
    [address('image/png', data), w, h, type] as const,
  );
  return Buffer.from(text, 'base64');
}

const plain = await chromium.launch({ executablePath: process.env.CHROMIUM }),
  { page, hub, close } = await openDemo(
    { viewport: { width: W, height: H }, deviceScaleFactor: 2 },
    // Topics are only in the sample, the extension has no such view.
    async page => {
      await page.route('**/sample.ts*', async route => {
        const answer = await route.fetch();
        await route.fulfill({ response: answer, body: (await answer.text()).replace('topics: true', 'topics: false') });
      });
    },
  );
try {
  const canvas = await plain.newPage(),
    settled = async () => {
      await page.waitForTimeout(700);
      await page.waitForFunction('!window.hub.state.running && !window.hub.state.loading.size', null, {
        timeout: 120_000,
      });
      await page.waitForTimeout(400);
    },
    shoot = async (name: string) => {
      const data = await smaller(canvas, await page.screenshot(), W, H, 'image/jpeg');
      writeFileSync(at(`./images/${name}.jpg`), data);
      console.log(name);
    },
    show = (name: string) =>
      page.evaluate(name => {
        const { hub } = window as unknown as Shown,
          c = hub.state.items.find(c => c.card.page === name);
        if (!c) throw new Error(name);
        hub.state.show(c);
      }, name);

  // ---------- the icon ----------
  for (const size of [16, 32, 48, 128]) {
    await canvas.setViewportSize({ width: size, height: size });
    await canvas.setContent(
      `<body style="margin:0"><img style="display:block" width="${size}" height="${size}" src="${svg(size < 48 ? 'icon-small' : 'icon')}">`,
    );
    await canvas.waitForFunction(() => document.images[0].complete);
    writeFileSync(at(`../public/icon/${size}.png`), await canvas.screenshot({ omitBackground: true }));
  }

  // ---------- the screenshots ----------
  await page.evaluate(
    async ([shown, packs, note]) => {
      const { hub } = window as unknown as Shown,
        all = hub.state.items.map(c => c.card),
        groups = packs.map(([name], i) => ({ id: `shown${i}`, name, made: i + 1 })),
        cards = shown.map(([i, url]) => {
          const card = all.find(c => c.page === url);
          if (!card) throw new Error(url);
          card.groups = packs.flatMap(([, list], n) => (list.includes(i) ? [groups[n].id] : []));
          if (i === 2) card.note = note;
          return card;
        });
      await hub.read({ given: { cards, groups } });
      hub.go('all');
    },
    [SHOWN.map(i => [i, deck[i].url] as const), PACKS, NOTE] as const,
  );
  await settled();
  await shoot('1-collection');
  /** Opens a card and lets the pointer rest on it, so that it is tilted. */
  const open = async (i: number, x: number, y: number) => {
      await show(deck[i].url);
      await page.locator('#roll').waitFor({ state: 'visible' });
      await settled();
      await page.mouse.move(W / 2, H / 2);
      await page.mouse.move(x, y, { steps: 12 });
      await page.waitForTimeout(1500);
    },
    leave = async () => {
      await page.mouse.move(2, H / 2);
      for (let n = 0; n < 4 && (await hub(h => !!h.state.open)); n++) {
        await page.keyboard.press('Escape');
        await settled();
      }
    };
  await open(9, 735, 190);
  await shoot('2-card');
  await leave();
  await open(2, 640, 300);
  await page.keyboard.press('Space');
  await page.locator('#back-side').waitFor({ state: 'visible', timeout: 120_000 });
  await page.waitForTimeout(1500);
  await shoot('3-note');
  await leave();
  await hub(h => {
    const pack = h.state.spots.find(s => s.pack.name === 'Museums');
    if (pack) h.state.enter(pack.pack);
  });
  await settled();
  await page.mouse.move(2, H / 2);
  await settled();
  await shoot('4-pack');
  await leave();
  await hub(h => h.go('all'));
  await open(8, 640, 300);
  await page.locator('#acts').click();
  await page.locator('#tune').click();
  await page.waitForTimeout(3000);
  await shoot('5-edit');

  // ---------- the promotional tiles ----------
  const font = address('font/woff2', readFileSync(at('../src/hub/fonts/golos-text-latin-wght-normal.woff2'))),
    art = (i: number) => address('image/webp', readFileSync(at(`../playground/hub/public/art/${deck[i].file}.webp`)));
  const tile = async (name: string, w: number, h: number, words: string, cards: [i: number, style: string][]) => {
    await canvas.setViewportSize({ width: w, height: h });
    await canvas.setContent(`<style>
      @font-face { font-family: Golos; src: url(${font}); font-weight: 400 900 }
      body { margin: 0; width: ${w}px; height: ${h}px; overflow: hidden; position: relative; color: #21231a;
        background: radial-gradient(circle at 20% 0, #f4f7ed, #d5d7cd 65%, #c8cbbf); font-family: Golos }
      img { position: absolute; filter: drop-shadow(0 .03em .02em #21231a55) drop-shadow(0 .16em .14em #21231a40); font-size: ${h / 3}px }
      div { position: absolute; ${words} } b { display: block; font-weight: 700; letter-spacing: -.035em; line-height: 1 }
      span { display: block; font-weight: 500; opacity: .75; font-size: .38em; margin-top: .55em }
    </style>${cards.map(([i, style]) => `<img src="${art(i)}" style="${style}">`).join('')}
    <div><b>${NAME}</b><span>Sites become cards</span></div>`);
    await canvas.evaluate(async () => {
      await Promise.all([...document.images].map(i => i.decode()));
      await document.fonts.ready;
    });
    writeFileSync(at(`./images/${name}.png`), await canvas.screenshot());
  };
  await tile('promo-440x280', 440, 280, 'left: 28px; top: 100px; font-size: 48px', [
    [4, 'height: 168px; left: 212px; top: 74px; transform: rotate(-13deg)'],
    [14, 'height: 168px; left: 296px; top: 74px; transform: rotate(12deg)'],
    [9, 'height: 196px; left: 246px; top: 40px; transform: rotate(-1deg)'],
  ]);
  await tile('marquee-1400x560', 1400, 560, 'left: 96px; top: 198px; font-size: 112px', [
    [4, 'height: 320px; left: 610px; top: 140px; transform: rotate(-14deg)'],
    [0, 'height: 350px; left: 755px; top: 95px; transform: rotate(-6deg)'],
    [14, 'height: 320px; left: 1085px; top: 140px; transform: rotate(13deg)'],
    [9, 'height: 380px; left: 920px; top: 85px; transform: rotate(3deg)'],
  ]);
} finally {
  await close();
  await plain.close();
}
