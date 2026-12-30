// Frames a second and the longest wait between two of them, for trying the page on a real phone.
import { make as el } from '../../src/card/rows';

export function rateButton(): HTMLButtonElement {
  const text = el('output', { className: 'rate', hidden: true });
  document.body.append(text);
  let on = 0,
    last = 0,
    told = 0,
    gaps: number[] = [];
  function look(now: number) {
    on = requestAnimationFrame(look);
    const gap = now - last;
    last = now;
    if (gap > 1000) return; // the page was in the background
    gaps.push(gap);
    if (now - told < 1000) return;
    told = now;
    const fps = Math.round((gaps.length * 1000) / gaps.reduce((a, b) => a + b));
    text.textContent = `${fps} fps, longest frame ${Math.round(Math.max(...gaps))} ms`;
    gaps = [];
  }
  const button = el('button', {
    type: 'button',
    textContent: 'Frame rate',
    onclick() {
      cancelAnimationFrame(on);
      text.hidden = !text.hidden;
      button.setAttribute('aria-pressed', String(!text.hidden));
      if (text.hidden) return;
      last = told = performance.now();
      gaps = [];
      on = requestAnimationFrame(look);
    },
  });
  return button;
}

type Hub = Awaited<ReturnType<typeof import('../../src/hub/hub').createHub>>;
/** Scrolls the list and opens cards by itself, then shows how evenly the frames came. */
export function testButton(hub: Hub, start: () => void): HTMLButtonElement {
  const text = el('pre', { className: 'rate test', hidden: true });
  text.onclick = () => {
    text.hidden = true;
  };
  document.body.append(text);
  const pause = (ms: number) => new Promise(done => setTimeout(done, ms));
  /** The times between frames while `work` goes on. */
  async function watch(work: () => Promise<unknown>) {
    const gaps: number[] = [];
    let last = 0,
      on = 0;
    const look = (now: number) => {
      if (last) gaps.push(now - last);
      last = now;
      on = requestAnimationFrame(look);
    };
    on = requestAnimationFrame(look);
    await work();
    cancelAnimationFrame(on);
    return gaps.sort((a, b) => a - b);
  }
  const line = (name: string, gaps: number[], base: number) => {
    const at = (k: number) => gaps[Math.min(gaps.length - 1, Math.floor(gaps.length * k))] ?? 0,
      fps = Math.round((gaps.length * 1000) / gaps.reduce((a, b) => a + b, 1)),
      late = gaps.filter(g => g > base * 1.6).length;
    return `${name.padEnd(8)}${String(fps).padStart(4)} fps  late ${late}/${gaps.length}  longest ${Math.round(at(1))} ms`;
  };
  async function run() {
    start();
    text.hidden = false;
    text.textContent = 'Testing, about 20 seconds. Don’t touch the page.';
    await pause(600);
    const idle = await watch(() => pause(900)),
      base = idle[Math.floor(idle.length / 2)] ?? 16.7,
      out = [`screen  ${Math.round(1000 / base)} Hz, ${innerWidth}×${innerHeight} at ${devicePixelRatio.toFixed(2)}`];
    const scroll = await watch(async () => {
      for (const v of [-900, -2600, -3800, 3800, 3800]) {
        hub.state.glide(v);
        await pause(1300);
      }
    });
    out.push(line('scroll', scroll, base));
    const open: number[] = [],
      close: number[] = [],
      waits: number[] = [];
    const cards = new Map(hub.state.items.filter(c => c.on && !c.pack).map(c => [c.card.card.style, c]));
    for (const c of [...cards.values()].slice(0, 5)) {
      const t = performance.now();
      open.push(
        ...(await watch(async () => {
          hub.state.show(c);
          while (!document.querySelector('#room.live') && performance.now() - t < 4000) await pause(8);
          waits.push(performance.now() - t);
          await pause(900);
        })),
      );
      close.push(
        ...(await watch(async () => {
          hub.state.hide();
          await pause(700);
        })),
      );
      await pause(200);
    }
    const sort = (l: number[]) => l.sort((a, b) => a - b);
    out.push(line('open', sort(open), base), line('close', sort(close), base));
    out.push(`3D after ${waits.map(w => Math.round(w)).join(', ')} ms`);
    if (hub.state.weak) out.push('fewer pixels while moving: on');
    text.textContent = `${out.join('\n')}\n\nTap to close`;
  }
  return el('button', { type: 'button', textContent: 'Speed test', onclick: run });
}
