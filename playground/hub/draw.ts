// The sample collection keeps ready pictures, but its designs are worked out by the engine from a number.
// When the engine begins to choose other designs, the pictures have to be drawn again: bun run hub:draw
import { writeFileSync } from 'node:fs';
import type { Hub } from '../../src/hub/hub';
import type { HubSource } from '../../src/hub/source';
import { openDemo } from '../../tests/browser/demo.ts';
import deck from './deck.json' with { type: 'json' };

const CELLS = 12, // as in sample.ts
  { page, close } = await openDemo({});
const save = (name: string, data: string) =>
  writeFileSync(new URL(`./public/${name}`, import.meta.url), Buffer.from(data, 'base64'));
try {
  await page.evaluate(CELLS => {
    const sheet = document.createElement('canvas');
    [sheet.width, sheet.height] = [CELLS * 168, CELLS * 200];
    Object.assign(window, {
      sheet,
      pack: async (canvas: HTMLCanvasElement, quality: number) => {
        const blob = await new Promise<Blob | null>(done => canvas.toBlob(done, 'image/webp', quality));
        if (blob?.type !== 'image/webp') throw new Error('no WebP');
        let text = '';
        for (const b of new Uint8Array(await blob.arrayBuffer())) text += String.fromCharCode(b);
        return btoa(text);
      },
    });
  }, CELLS);
  interface Page {
    hub: Hub;
    sample: HubSource;
    sheet: HTMLCanvasElement;
    pack(canvas: HTMLCanvasElement, quality: number): Promise<string>;
  }
  for (const { url, art, file } of deck) {
    const picture = await page.evaluate(
      async ([url, art, CELLS]) => {
        const { hub, sample, sheet, pack } = window as unknown as Page,
          card = hub.state.items.find(c => c.card.page === url)?.card;
        if (!card) throw new Error(url);
        await hub.state.face.draw(card);
        const sharp = await sample.sharp(card);
        if (!(sharp instanceof ImageBitmap)) throw new Error(url);
        const [w, h] = [168, 200],
          whole = document.createElement('canvas');
        [whole.width, whole.height] = [sharp.width, sharp.height];
        whole.getContext('2d')?.drawImage(sharp, 0, 0);
        const small = await createImageBitmap(whole, { resizeWidth: w, resizeHeight: h, resizeQuality: 'medium' });
        sheet.getContext('2d')?.drawImage(small, (art % CELLS) * w, Math.floor(art / CELLS) * h);
        return pack(whole, 0.92);
      },
      [url, art, CELLS] as const,
    );
    save(`art/${file}.webp`, picture);
  }
  save(
    'small.webp',
    await page.evaluate(() => {
      const { sheet, pack } = window as unknown as Page;
      return pack(sheet, 0.95);
    }),
  );
  console.log(deck.length, 'pictures drawn');
} finally {
  await close();
}
