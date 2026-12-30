// The rows of the menu, one for each kind of control. A row shows a value and tells when the hand changes it.
import type { ChoiceControl, ColorControl, Control, RangeControl, TextControl, Value } from '../engine/types';
import { glyph } from './glyphs';

export interface Row {
  el: HTMLElement;
  /** `glide`: the value moves to its new place instead of jumping. */
  set(value: Value, glide?: boolean): void;
}

export function make<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  ...kids: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...kids);
  return el;
}
function drawing<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  html: string,
  props?: Partial<HTMLElementTagNameMap[K]>,
) {
  const el = make(tag, props);
  el.innerHTML = html;
  return el;
}
// A value that follows the hand is written at most once per frame.
export const soon = (fn: () => void) => {
  let wait = 0;
  return () => {
    cancelAnimationFrame(wait);
    wait = requestAnimationFrame(fn);
  };
};
const idOf = (c: Control) => 'c-' + c.key.replace(/\W/g, '-');

/** `edit` hears a new value, `joined` when it is one more step of the same drag. */
export function createRows(edit: (key: string, value: Value, joined?: boolean) => void) {
  // The whole row is the slider. Under the hand the fill has no easing; it glides only when a new design sets it.
  function slider(c: RangeControl): Row {
    const fill = make('i', { className: 'fill' }),
      out = make('output'),
      i = make('input', {
        type: 'range',
        id: idOf(c),
        min: String(c.min),
        max: String(c.max),
        step: String(c.step ?? 'any'),
      });
    out.setAttribute('for', i.id);
    const say = (glide = false) => {
      const k = (+i.value - c.min) / (c.max - c.min);
      fill.style.transition = glide ? '' : 'none';
      fill.style.transform = `translateX(${(k - 1) * 100}%)`;
      out.textContent = Number.isInteger(c.step) ? i.value : Math.round(k * 100) + '%';
      i.setAttribute('aria-valuetext', out.textContent);
    };
    const send = soon(() => edit(c.key, +i.value, true));
    i.addEventListener('input', () => {
      say();
      send();
    });
    return {
      el: make('div', { className: 'row slide' }, fill, i, make('label', { htmlFor: i.id, textContent: c.label }), out),
      set(v, glide) {
        i.value = String(v);
        say(glide);
      },
    };
  }
  // A choice shows its shapes; the name of the one under the pointer stands beside the label.
  function choice(c: ChoiceControl): Row {
    const word = make('span', { className: 'word' }),
      name = (v: Value) => c.options.find(o => o[0] === v)?.[1] ?? '',
      mark = make('i', { className: 'mark' }),
      set = make('div', { className: 'set', id: idOf(c) }, mark);
    let now: Value = '';
    set.setAttribute('role', 'radiogroup');
    set.setAttribute('aria-label', c.label);
    const radios = c.options.map(([v, text]) => {
      const i = make('input', { type: 'radio', name: idOf(c), value: v }),
        pic = glyph(c.key, v),
        box = drawing('label', pic, { title: text, className: pic ? '' : 'text' });
      if (!pic) box.append(text);
      i.setAttribute('aria-label', text);
      box.prepend(i);
      set.append(box);
      i.onchange = () => {
        show(v, true);
        edit(c.key, v);
      };
      box.onpointerenter = e => {
        if (e.pointerType === 'mouse') word.textContent = text;
      };
      box.onpointerleave = () => {
        word.textContent = name(now);
      };
      return i;
    });
    const show = (v: Value, glide = false) => {
      now = v;
      const n = c.options.findIndex(o => o[0] === v);
      radios[n].checked = true;
      mark.style.transition = glide ? '' : 'none';
      mark.style.transform = `translateX(${n * 100}%)`;
      word.textContent = name(v);
    };
    set.style.setProperty('--n', String(c.options.length));
    return {
      el: make('div', { className: 'row pick' }, make('span', { textContent: c.label }), word, set),
      set: show,
    };
  }
  function toggle(c: ChoiceControl): Row {
    const i = make('input', { type: 'checkbox', id: idOf(c) });
    i.setAttribute('role', 'switch');
    i.onchange = () => edit(c.key, i.checked ? 'on' : 'off');
    return {
      el: make('div', { className: 'row flip' }, make('label', { htmlFor: i.id, textContent: c.label }), i),
      set(v) {
        i.checked = v === 'on';
      },
    };
  }
  function ink(c: ColorControl): Row {
    const i = make('input', { type: 'color', id: idOf(c), title: c.label }),
      el = make('div', { className: 'ink' }, i);
    i.setAttribute('aria-label', c.label);
    const tone = () => {
      const [r, g, b] = [1, 3, 5].map(k => parseInt(i.value.slice(k, k + 2), 16));
      el.classList.toggle('light', r * 0.3 + g * 0.59 + b * 0.11 > 140);
    };
    const send = soon(() => {
      edit(c.key, i.value, true);
    });
    i.addEventListener('input', () => {
      tone();
      send();
    });
    return {
      el,
      set(v) {
        i.value = String(v);
        tone();
      },
    };
  }
  const row = (c: Exclude<Control, TextControl>): Row =>
    c.type === 'range'
      ? slider(c)
      : c.type === 'color'
        ? ink(c)
        : c.options.every(o => o[0] === 'on' || o[0] === 'off')
          ? toggle(c)
          : choice(c);

  return row;
}
