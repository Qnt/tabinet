import { type Painter, SMALL, WIDE } from './painter';
import type { HubCard, HubSource } from './source';

interface Slot {
  layer: number;
  started: boolean;
  ready: boolean;
  placeholder?: boolean;
}

export function thumbnails(
  paint: Pick<Painter, 'data' | 'small' | 'capacity'>,
  source: Pick<HubSource, 'small' | 'picture'>,
  wake: () => void,
  fill: (card: HubCard) => void,
) {
  const slots = new Map<string, Slot>(),
    wanted = new Map<string, HubCard>(),
    offsets: number[] = [],
    keys: string[] = [];
  const pad = document.createElement('canvas'),
    x = pad.getContext('2d') as CanvasRenderingContext2D;
  const [w, h] = SMALL,
    cw = w / WIDE;
  pad.width = w;
  pad.height = h;
  let active = 0;
  function blank(layer: number, card: HubCard) {
    x.clearRect(0, 0, w, h);
    x.fillStyle = card.card.colors.paper;
    x.beginPath();
    x.roundRect((w - cw) / 2, (h - cw * 1.2) / 2, cw, cw * 1.2, 6);
    x.fill();
    paint.small(layer, pad);
  }
  function assign(key: string) {
    const oldest = slots.keys().next().value;
    let layer = slots.size;
    if (slots.size >= paint.capacity && oldest !== undefined && !wanted.has(oldest)) {
      layer = slots.get(oldest)!.layer;
      slots.delete(oldest);
    }
    slots.set(key, { layer, started: false, ready: false });
  }
  async function load(key: string, card: HubCard, slot: Slot) {
    active++;
    slot.started = true;
    try {
      const image = await source.small(card);
      try {
        if (slots.get(key) !== slot || source.picture(card) !== key) return;
        if (image) {
          paint.small(slot.layer, image);
          slot.ready = true;
        } else fill(card);
      } finally {
        if (image instanceof ImageBitmap) image.close();
      }
    } catch (error) {
      console.error(error);
    } finally {
      active--;
      wake();
    }
  }
  return {
    refresh() {
      for (const [key, slot] of slots) if (!slot.ready) slots.set(key, { ...slot, started: false });
    },
    use(key: string, card: HubCard, offset: number) {
      offsets.push(offset);
      keys.push(key);
      wanted.set(key, card);
    },
    ahead(key: string, card: HubCard) {
      if (wanted.size < paint.capacity) wanted.set(key, card);
    },
    flush() {
      // Stationary frames and hover animations need no cache reordering.
      if (!wanted.size) return;
      // Pin cache hits before assigning misses, including when scrolling backwards.
      let misses = false;
      for (const key of wanted.keys())
        if (!slots.has(key)) {
          misses = true;
          break;
        }
      if (misses) {
        for (const key of wanted.keys()) {
          const slot = slots.get(key);
          if (slot) {
            slots.delete(key);
            slots.set(key, slot);
          }
        }
        for (const key of wanted.keys()) if (!slots.has(key)) assign(key);
      }
      for (let i = 0; i < keys.length; i++) {
        const slot = slots.get(keys[i])!;
        if (!slot.ready && !slot.placeholder) {
          blank(slot.layer, wanted.get(keys[i])!);
          slot.placeholder = true;
        }
        paint.data[offsets[i]] = slot.layer;
      }
      keys.length = offsets.length = 0;
      for (const [key, card] of wanted) {
        if (active >= 6) break;
        const slot = slots.get(key);
        if (slot && !slot.started) void load(key, card, slot);
      }
      wanted.clear();
    },
    replace(key: string, image: HTMLCanvasElement) {
      const slot = slots.get(key);
      if (!slot) return;
      // An older decode may still be in flight.
      slots.set(key, { layer: slot.layer, started: true, ready: true });
      x.clearRect(0, 0, w, h);
      x.imageSmoothingQuality = 'high';
      x.drawImage(image, 0, 0, w, h);
      paint.small(slot.layer, pad);
    },
  };
}
