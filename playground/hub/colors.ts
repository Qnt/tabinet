// The color picker of the demo page: palettes and their colors, seen at once on the whole collection. It lies on a plain
// grey and never takes the colors it changes, since a colored frame misleads the eye.
import { make as el, soon } from '../../src/card/rows';
import type { Hub } from '../../src/hub/hub';
import { INKS } from '../../src/hub/inks';
import './colors.css';
import { contrast, type Lch, toHex, toLch } from './oklch';
import { onAccent, PALETTES, type Palette, ROLES, type Side, softOf, wearing } from './palettes';

const KEY = 'colors',
  OWN = structuredClone(INKS),
  copy = (): Palette[] => structuredClone(PALETTES) as Palette[];

interface Kept {
  /** The name of the one that is on. */
  on: string;
  palettes: Palette[];
}
const isHex = (v: unknown) => typeof v === 'string' && /^#[0-9a-f]{6}$/.test(v),
  isSide = (s: Side | undefined, like: Side) =>
    !!s &&
    ROLES.every(r => isHex(s[r])) &&
    Array.isArray(s.folders) &&
    s.folders.length === like.folders.length &&
    s.folders.every(isHex);
/** What was mixed before the page was loaded again. */
function kept(): { at: number; palettes: Palette[] } {
  const fresh = copy();
  try {
    const was = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Kept | null;
    if (!was) return { at: 0, palettes: fresh };
    return {
      at: Math.max(
        0,
        fresh.findIndex(p => p.name === was.on),
      ),
      palettes: fresh.map(p => {
        const own = was.palettes.find(o => o.name === p.name);
        return own && isSide(own.light, p.light) && isSide(own.dark, p.dark)
          ? { ...p, light: own.light, dark: own.dark }
          : p;
      }),
    };
  } catch {
    return { at: 0, palettes: fresh };
  }
}

/** The button for the list behind "...". */
export function colorsButton(hub: Hub, start: () => void): HTMLButtonElement {
  let { at, palettes } = kept(),
    role: (typeof ROLES)[number] | number = 'accent', // a number is a folder
    now: Lch = [0, 0, 0]; // kept apart from the written color: a grey one has no hue to come back to
  const style = el('style');
  document.head.append(style);

  const isDark = () => {
      const { theme } = document.documentElement.dataset;
      return theme ? theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
    },
    palette = () => palettes[at],
    side = () => palette()[isDark() ? 'dark' : 'light'],
    get = () => (typeof role === 'number' ? side().folders[role] : side()[role]),
    changed = (i: number) => JSON.stringify(palettes[i]) !== JSON.stringify(PALETTES[i]);

  /** The same as in the menu of the collection. */
  const theme = (t: 'light' | 'dark') => document.querySelector<HTMLElement>(`#themes [data-id="${t}"]`)?.click();

  // ---------- the panel ----------
  const button = (text: string, onclick: () => void, className = '') =>
      el('button', { type: 'button', textContent: text, onclick, className }),
    list = el('div', { className: 'palettes', role: 'group', ariaLabel: 'Palettes' }),
    chosen = el('p', { className: 'chosen' }),
    themes = (['light', 'dark'] as const).map(t => button(t === 'light' ? 'Light' : 'Dark', () => theme(t))),
    roles = el('div', { className: 'roles' }),
    folders = el('div', { className: 'folders' }),
    sliders = (
      [
        ['Lightness', 1, 0.001],
        ['Chroma', 0.3, 0.001],
        ['Hue', 360, 0.5],
      ] as const
    ).map(([name, max, step], i) => {
      const id = `colors-${name.toLowerCase()}`,
        input = el('input', { type: 'range', id, min: '0', max: String(max), step: String(step) }),
        out = el('output');
      input.oninput = () => {
        now = now.map((v, j) => (j === i ? +input.value : v)) as unknown as Lch;
        write(toHex(now));
      };
      // `htmlFor`, or the label would belong to the output.
      return { input, out, row: el('label', { htmlFor: id }, el('span', { textContent: name }), out, input) };
    }),
    hex = el('input', { type: 'text', className: 'hex', maxLength: 7, spellcheck: false, autocomplete: 'off' }),
    dropper = button('Pick from screen', async () => {
      const Dropper = (window as unknown as { EyeDropper: new () => { open(): Promise<{ sRGBHex: string }> } })
        .EyeDropper;
      try {
        take((await new Dropper().open()).sRGBHex);
      } catch {
        // Escape was pressed.
      }
    }),
    checks = el('dl', { className: 'checks' }),
    reset = button('Reset', () => {
      palettes[at] = copy()[at];
      choose();
    }),
    text = button('Copy colors', async () => {
      const line = (s: Side) => [...ROLES.map(r => `${r} ${s[r]}`), `folders ${s.folders.join(' ')}`].join(', '),
        p = palette();
      const done = await navigator.clipboard
        .writeText(`${p.name}${changed(at) ? ', changed' : ''}\nLight: ${line(p.light)}\nDark: ${line(p.dark)}`)
        .then(
          () => 'Copied',
          () => 'Couldn’t copy',
        );
      text.textContent = done;
      setTimeout(() => {
        text.textContent = 'Copy colors';
      }, 1500);
    }),
    close = button('Close', () => show(false)),
    panel = el(
      'section',
      { id: 'colors', hidden: true, ariaLabel: 'Colors' },
      el('header', {}, el('h2', { textContent: 'Colors' }), close),
      list,
      chosen,
      el('div', { className: 'sides', role: 'group', ariaLabel: 'Theme' }, ...themes),
      roles,
      folders,
      el('div', { className: 'mix' }, ...sliders.map(s => s.row), el('div', { className: 'by-hand' }, hex, dropper)),
      checks,
      el('footer', {}, reset, text),
    );
  hex.ariaLabel = 'Color code';
  dropper.hidden = !('EyeDropper' in window);
  document.body.append(panel);

  const swatch = (color: string) => {
      const i = el('i');
      i.style.background = color;
      return i;
    },
    cards = palettes.map((p, i) => {
      // A small picture of it: the ground, the bar on it, words and what is chosen.
      const bar = el('span'),
        b = el('button', { type: 'button', title: p.name, onclick: () => choose(i) }, bar);
      list.append(b);
      return { b, bar, title: p.name };
    }),
    parts = [
      ...ROLES.map(r => {
        const i = swatch('');
        const b = el(
          'button',
          { type: 'button', onclick: () => pick(r) },
          i,
          el('span', { textContent: r[0].toUpperCase() + r.slice(1) }),
        );
        roles.append(b);
        return { b, i, role: r as typeof role };
      }),
      ...PALETTES[0].light.folders.map((_, n) => {
        const i = swatch(''),
          b = el('button', { type: 'button', ariaLabel: `Folder ${n + 1}`, onclick: () => pick(n) }, i);
        folders.append(b);
        return { b, i, role: n as typeof role };
      }),
    ];
  folders.prepend(el('span', { textContent: 'Folders' }));

  // ---------- what it does ----------
  const put = () => {
      // The colors of the extension are its own until somebody changes them.
      const own = at === 0 && !changed(0),
        made = own ? null : wearing(palette());
      style.textContent = made?.css ?? '';
      Object.assign(INKS, made?.inks ?? OWN);
      hub.tint();
    },
    paint = soon(() => {
      put();
      draw();
    });
  let saving = 0;
  function keep() {
    clearTimeout(saving);
    saving = window.setTimeout(() => {
      try {
        localStorage.setItem(KEY, JSON.stringify({ on: palettes[at].name, palettes } satisfies Kept));
      } catch {
        // It holds until the page is closed.
      }
    }, 200);
  }
  function write(color: string) {
    const s = side();
    if (typeof role === 'number') s.folders[role] = color;
    else s[role] = color;
    keep();
    paint();
  }
  function take(color: string) {
    now = toLch(color);
    write(color.toLowerCase());
  }
  function pick(r: typeof role) {
    role = r;
    now = toLch(get());
    draw();
  }
  function choose(i = at) {
    at = i;
    now = toLch(get());
    keep();
    paint();
  }
  hex.oninput = () => {
    const v = `#${hex.value.trim().replace(/^#/, '').toLowerCase()}`;
    if (isHex(v)) take(v);
  };
  hex.onblur = () => {
    hex.value = get();
  };

  function draw() {
    if (panel.hidden) return;
    const dark = isDark(),
      s = side();
    for (const [i, c] of cards.entries()) {
      const p = palettes[i][dark ? 'dark' : 'light'];
      c.b.style.background = p.background;
      c.bar.style.background = p.controls;
      c.bar.replaceChildren(swatch(p.accent), swatch(p.text));
      c.b.ariaLabel = c.title + (changed(i) ? ', changed' : '');
      c.b.ariaPressed = String(i === at);
    }
    chosen.replaceChildren(
      el('strong', { textContent: cards[at].b.ariaLabel ?? '' }),
      el('span', { textContent: PALETTES[at].from }),
    );
    themes[0].ariaPressed = String(!dark);
    themes[1].ariaPressed = String(dark);
    for (const p of parts) {
      p.i.style.background = typeof p.role === 'number' ? s.folders[p.role] : s[p.role];
      p.b.ariaPressed = String(p.role === role);
    }
    const shown = [`${Math.round(now[0] * 100)}%`, now[1].toFixed(3), `${Math.round(now[2])}°`];
    for (const [i, { input, out }] of sliders.entries()) {
      input.value = String(now[i]);
      out.textContent = shown[i];
      // What each place of the slider would give, with the other two as they are.
      const stops = Array.from({ length: 13 }, (_, n) =>
        toHex(now.map((v, j) => (j === i ? (+input.max * n) / 12 : v)) as unknown as Lch),
      );
      input.style.setProperty('--track', `linear-gradient(90deg, ${stops.join(', ')})`);
      input.style.setProperty('--here', get());
    }
    if (document.activeElement !== hex) hex.value = get();
    checks.replaceChildren(
      ...(
        [
          ['Text on background', s.text, s.background, 4.5],
          ['Quiet text on controls', softOf(s), s.controls, 4.5],
          ['Words on accent', onAccent(s.accent), s.accent, 4.5],
          ['Accent on background', s.accent, s.background, 3],
        ] as const
      ).map(([name, a, b, least]) => {
        const k = contrast(a, b);
        // Not rounded up: 4.46 is not enough.
        return el(
          'div',
          { className: k < least ? 'low' : '' },
          el('dt', { textContent: name }),
          el('dd', { textContent: `${(Math.floor(k * 10) / 10).toFixed(1)}${k < least ? `, needs ${least}` : ''}` }),
        );
      }),
    );
    reset.disabled = !changed(at);
  }

  // ---------- coming and going ----------
  function show(on: boolean) {
    panel.hidden = !on;
    open.setAttribute('aria-pressed', String(on));
    if (on) draw();
    else document.getElementById('more')?.focus();
  }
  // A letter typed here is not for the search of the collection, nor an arrow for its cards.
  panel.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Escape') show(false);
  });
  const themed = () => {
    now = toLch(get());
    paint();
  };
  new MutationObserver(themed).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', themed);
  const open = button('Colors', () => {
    const on = !!panel.hidden;
    start();
    show(on);
    if (on) cards[at].b.focus();
  });
  now = toLch(get());
  put();
  return open;
}
