// Draws cards with WebGL 2: into the page's own context with `render`, or on any 2D canvas with `draw`.
import type { Back } from './backs';
import { canvas, pen } from './canvas';
import { clean } from './cards';
import { clamp, hash, lab, masses } from './core';
import { plan } from './layout';
import { init as initFonts, ready, scale } from './lettering';
import { type Drawing, dials, edgeOf, ground, lettering, type Places, pattern, places, scenery } from './materials';
import { SHADERS } from './shaders';
import { stripSizes } from './strips';
import type { Card, Palette, Portrait, Style, Vec2, Vec3 } from './types';

/** Visible area in object units; the object itself is 1 by 1.2. */
const W = 1.26,
  H = 1.5;
const lin = (h: string) =>
  [1, 3, 5].map(i => {
    const v = parseInt(h.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as Vec3;

// A card is baked once for its size (relief, pattern, colours, words, shadow), then every tilt costs one short light pass.
type Uniforms = (name: string) => WebGLUniformLocation | null;
interface Program {
  p: WebGLProgram;
  f: WebGLShader;
  u: Record<string, WebGLUniformLocation | null>;
  /** Linked and checked. */
  ok: boolean;
}
/** One drawing of a bake: the whole of it or strip by strip. */
interface Pass {
  name: string;
  o: CardObject;
  fb: WebGLFramebuffer;
  w: number;
  h: number;
  src: Partial<Record<'field' | 'grid' | 'label', WebGLTexture>>;
}

const BUDGET = 96e6,
  baked = new Set<CardObject>();
let gl!: WebGL2RenderingContext,
  cv!: HTMLCanvasElement,
  progs: Record<string, Program> = {},
  vao: WebGLVertexArrayObject,
  vbo: WebGLBuffer,
  vs: WebGLShader,
  own = false,
  clock = 0;
const lit: Partial<Record<Style, boolean>> = {};
let strips = stripSizes();
// Kinds of textures a bake writes, and bytes per pixel.
const FORMAT = { n: ['RG16F', 4], N: ['RGBA16F', 8], c: ['RGB10_A2', 4], w: ['RGBA8', 4], v: ['RG8', 2] } as const;
function setup() {
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) return false;
  gl.getExtension('KHR_parallel_shader_compile');
  progs = {};
  baked.clear();
  for (const k in lit) delete lit[k as Style];
  strips = stripSizes();
  vs = gl.createShader(gl.VERTEX_SHADER) as WebGLShader;
  gl.shaderSource(
    vs,
    `#version 300 es\nin vec2 a; out vec2 uv; void main(){ uv = a * vec2(${W / 2}, ${H / 2}); gl_Position = vec4(a, 0., 1.); }`,
  );
  gl.compileShader(vs);
  vao = gl.createVertexArray();
  vbo = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);
  return true;
}
// With a WebGL 2 context of your own the cards are drawn by `render`; without one the engine makes a small context for `draw`.
function init(context?: WebGL2RenderingContext): boolean {
  initFonts();
  own = !context;
  if (context) {
    gl = context;
    return setup();
  }
  cv = canvas(16, 16);
  const made = cv.getContext('webgl2', {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: 'low-power',
  });
  if (!made) return false;
  gl = made;
  cv.addEventListener('webglcontextlost', e => e.preventDefault());
  cv.addEventListener('webglcontextrestored', setup);
  return setup();
}
// Shaders are compiled for the materials in use only; `begin` does not wait for the result. `text`: of a shader that is not in the list, the back of a card.
function begin(name: string, text?: string): Program {
  if (progs[name]) return progs[name];
  const [style, part] = name.split(' ') as [Style, 'bake' | 'light' | 'photo'],
    f = gl.createShader(gl.FRAGMENT_SHADER) as WebGLShader,
    p = gl.createProgram();
  gl.shaderSource(f, text ?? (SHADERS[style][part] as string));
  gl.compileShader(f);
  gl.attachShader(p, vs);
  gl.attachShader(p, f);
  gl.bindAttribLocation(p, 0, 'a');
  gl.linkProgram(p);
  return (progs[name] = { p, f, u: {}, ok: false });
}
function program(name: string, text?: string): Uniforms {
  const g = begin(name, text);
  if (!g.ok) {
    if (!gl.getProgramParameter(g.p, gl.LINK_STATUS))
      throw new Error(name + ' ' + gl.getShaderInfoLog(g.f) + gl.getProgramInfoLog(g.p));
    gl.deleteShader(g.f);
    g.ok = true;
  }
  gl.useProgram(g.p);
  return (n: string) => (n in g.u ? g.u[n] : (g.u[n] = gl.getUniformLocation(g.p, n)));
}
// Compiles a material ahead of time, off the page's thread where the browser can. Resolves when a card of it can be drawn without a pause.
const warm = (style: Style, back?: Back) => {
  const g = [back ? begin(style + ' back', back.bake) : begin(style + ' bake'), begin(style + ' light')];
  if (SHADERS[style].photo && !back) g.push(begin(style + ' photo'));
  return new Promise<void>(done => {
    const look = () =>
      !gl ||
      gl.isContextLost() ||
      !gl.getExtension('KHR_parallel_shader_compile') ||
      g.every(q => q.ok || gl.getProgramParameter(q.p, 0x91b1))
        ? // Its letters are read now as well, not when a card of it is first asked for.
          done(gl ? ready(style) : undefined)
        : setTimeout(look, 12);
    look();
  });
};

function upload(src: HTMLCanvasElement, one: boolean, nearest: boolean) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  gl.texImage2D(gl.TEXTURE_2D, 0, one ? gl.R8 : gl.RGBA, one ? gl.RED : gl.RGBA, gl.UNSIGNED_BYTE, src);
  if (!nearest) gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, nearest ? gl.NEAREST : gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, nearest ? gl.NEAREST : gl.LINEAR);
  for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, w, gl.CLAMP_TO_EDGE);
  return t;
}

/** Name of a texture in the shader, how to draw it, one channel, hard pixels. */
type Source = [name: 'field' | 'grid' | 'label', draw: () => Drawing, one: boolean, hard: boolean];
interface Baked {
  t: WebGLTexture[];
  fb: WebGLFramebuffer;
  w: number;
  h: number;
  bytes: number;
  used: number;
}
/** One site and one card, ready to be drawn as often as needed. */
export interface CardObject extends Places {
  style: Style;
  card: Card;
  edge: number;
  pal: Palette;
  source(w: number): Source[];
  R: Float32Array;
  M: Float32Array;
  V: Float32Array;
  n: number;
  host: number;
  job: number;
  /** The place the material spreads from. */
  c0: Vec2;
  kind: number;
  /** The same tilt gives the same picture, so there is nothing to redraw. */
  still: boolean;
  /** This is the other side of the card. */
  back?: Back;
  buf: Baked | null;
}

// The drawn words are kept for a moment: while someone moves a slider, only the bake runs again.
const kept: { key: string | null; im: HTMLCanvasElement | null; timer?: ReturnType<typeof setTimeout> } = {
  key: null,
  im: null,
};
/** `back`: the other side of this card instead of its front. */
function make(p: Portrait, given: Card, back?: Back): CardObject {
  const card = clean(given),
    { style, seed } = card,
    name = (card.name || '').trim() || p.name,
    pal: Palette = { ...card.colors, dark: lab(card.colors.paper)[0] < 0.5 },
    host = (hash(p.host + (p.path || '')) + seed * 7919) >>> 0,
    r = plan(p, pal, host, card),
    m = masses(p).find(m => m.t === 'm') || { x: 0.3, y: 0.25, w: 0.4, h: 0.3 };
  const key = [
    style,
    name,
    p.host,
    ...(card.style === 'engraving' ? [card.layout, card.postmark === 'on' && seed] : []),
  ].join('|');
  const words = (w: number) => {
    const k = key + '|' + scale(w);
    if (kept.key !== k || !kept.im) {
      kept.key = k;
      kept.im = lettering(p, card, name);
    }
    clearTimeout(kept.timer);
    kept.timer = setTimeout(() => {
      kept.key = kept.im = null;
    }, 1500);
    return kept.im;
  };
  // Pictures the bake needs, each one a separate piece of work.
  const pictures = (w: number): Source[] => {
    const own = scenery(p, pal, card, name, host, r);
    if (own)
      return own.map(
        (draw, i): Source => [
          (['field', 'grid', 'label'] as const)[i],
          () => {
            scale(w);
            return draw ? draw() : canvas(1, 1);
          },
          i === 0,
          !draw,
        ],
      );
    return [
      ['field', () => ground(p), true, false],
      ['grid', () => pattern(p, pal, card, host), false, true],
      ['label', () => words(w), style !== 'engraving', false],
    ];
  };
  const source = (w: number): Source[] =>
    back ? pictures(w).map(s => (back.from?.includes(s[0]) ? s : [s[0], () => canvas(1, 1), s[2], true])) : pictures(w);
  const R = new Float32Array(192),
    M = new Float32Array(192),
    V = new Float32Array(8);
  R.set(r.R);
  M.set(r.M);
  V.set(dials(card, name));
  const c0: Vec2 = [-0.42 + 0.84 * clamp(m.x + m.w / 2, 0.24, 0.76), 0.515 - 0.93 * clamp(m.y + m.h / 2, 0.22, 0.72)],
    spots = places(card, r);
  return {
    style,
    card,
    edge: edgeOf(card),
    pal,
    source,
    R,
    M,
    V,
    n: r.n,
    host,
    job: 0,
    kind: r.bands || 0,
    still: true,
    back,
    buf: null,
    ...spots,
    c0: spots.c0 || c0,
  };
}
function common(U: Uniforms, o: CardObject) {
  gl.uniform2f(U('C0'), ...o.c0);
  gl.uniform1f(U('kind'), o.kind);
  gl.uniform1f(U('seed'), o.host % 97);
  gl.uniform1f(U('isDark'), o.pal.dark ? 1 : 0);
  for (const [k, c] of [
    ['cPaper', 'paper'],
    ['cInk', 'ink'],
    ['cA', 'a'],
    ['cB', 'b'],
    ['cC', 'c'],
  ] as const)
    gl.uniform3f(U(k), ...lin(o.pal[c]));
  gl.uniform4fv(U('V0'), o.V.subarray(0, 4));
  gl.uniform4fv(U('V1'), o.V.subarray(4));
  gl.uniform1i(U('N'), o.n);
  gl.uniform4fv(U('DP'), SHADERS[o.style].deep);
  gl.uniform1f(U('edge'), o.edge);
}
// Gives back the video memory of a card. The next draw bakes it again, so a card that only stands still can rest at once.
function rest(o: CardObject) {
  o.job = 0;
  release(o);
}
function release(o: CardObject) {
  if (!o.buf) return;
  if (baked.has(o)) {
    o.buf.t.forEach(t => gl.deleteTexture(t));
    gl.deleteFramebuffer(o.buf.fb);
    baked.delete(o);
  }
  o.buf = null;
}
function target(inner: number, w: number, h: number, filter: number) {
  const x = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, x);
  gl.texStorage2D(gl.TEXTURE_2D, 1, inner, w, h);
  for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, filter);
  for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
  return x;
}
// All the work of a bake, piece by piece. It stops after every piece; a piece that draws hands over a pass, which may be drawn whole or in strips.
function* work(o: CardObject, w: number, h: number): Generator<Pass | undefined, void> {
  const S = SHADERS[o.style],
    src: Pass['src'] = {},
    t: WebGLTexture[] = [];
  let fb: WebGLFramebuffer | null = null,
    fb2: WebGLFramebuffer | null = null,
    done = false,
    bytes = 0;
  try {
    for (const [k, draw, one, hard] of o.source(w)) {
      let c: Drawing = draw();
      if (!(c instanceof HTMLCanvasElement)) {
        let q = c.next();
        while (!q.done) {
          yield;
          q = c.next();
        }
        c = q.value;
      }
      if (c.width > 1) yield;
      src[k] = upload(c, one, hard);
      if (c.width > 1) yield;
    }
    if (S.photo && !o.back) {
      // a picture of its own, drawn a little larger than it will be seen, so that its edges come out smooth
      const half = [(o.edge > 9.5 ? 0.438 : 0.5) - 0.022, 0.578],
        a = Math.min(2048, Math.ceil((w / W) * half[0] * 2 * 1.5)),
        b = Math.ceil((a * half[1]) / half[0]);
      gl.deleteTexture(src.grid ?? null);
      src.grid = target(gl.RGBA8, a, b, gl.LINEAR);
      fb2 = gl.createFramebuffer();
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fb2);
      gl.framebufferTexture2D(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, src.grid, 0);
      yield { name: o.style + ' photo', o, fb: fb2, w: a, h: b, src: {} };
    }
    fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fb);
    [...S.keep].forEach((k, i) => {
      const [inner, size] = FORMAT[k as keyof typeof FORMAT],
        x = target(gl[inner], w, h, gl.LINEAR);
      t.push(x);
      gl.framebufferTexture2D(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, x, 0);
      bytes += size * w * h;
    });
    gl.drawBuffers(t.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
    yield { name: o.style + (o.back ? ' back' : ' bake'), o, fb, w, h, src };
    release(o);
    if (S.hold) {
      t.push(src.grid as WebGLTexture);
      delete src.grid;
    }
    o.buf = { t, fb, w, h, bytes, used: clock };
    baked.add(o);
    done = true;
    // Cards that have not been drawn for the longest time make room.
    let sum = 0;
    for (const q of [...baked].sort((a, b) => +(b === o) - +(a === o) || (b.buf?.used ?? 0) - (a.buf?.used ?? 0))) {
      sum += q.buf?.bytes ?? 0;
      if (sum > BUDGET && q !== o) release(q);
    }
  } finally {
    for (const x of Object.values(src)) gl.deleteTexture(x);
    if (fb2) gl.deleteFramebuffer(fb2);
    if (!done) {
      t.forEach(x => gl.deleteTexture(x));
      if (fb) gl.deleteFramebuffer(fb);
    }
  }
}
const OFF = ['BLEND', 'DEPTH_TEST', 'STENCIL_TEST', 'SCISSOR_TEST', 'CULL_FACE'] as const;
// Draws the rows from `y`, `rows` of them; without them the whole pass.
function pass(q: Pass, y = 0, rows = 0) {
  const o = q.o;
  gl.bindVertexArray(vao);
  for (const k of OFF) gl.disable(gl[k]);
  gl.colorMask(true, true, true, true);
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, q.fb);
  gl.viewport(0, 0, q.w, q.h);
  if (rows) {
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, y, q.w, rows);
  }
  const U = program(q.name, o.back?.bake);
  common(U, o);
  gl.uniform4fv(U('R'), o.R);
  gl.uniform4fv(U('M'), o.M);
  Object.entries(q.src).forEach(([k, t], i) => {
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.uniform1i(U(k), i);
  });
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.disable(gl.SCISSOR_TEST);
}
function bake(o: CardObject, w: number, h: number) {
  const before = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING);
  release(o);
  for (const q of work(o, w, h)) if (q) pass(q);
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, before);
}

// ---------- the same work without a pause ----------
// Runs `f` and leaves the context in its default state. It never asks WebGL what the state was: such a question waits for everything in the queue, a shader still compiling included.
function aside<T>(f: () => T): T {
  try {
    return f();
  } finally {
    for (let i = 3; i >= 0; i--) {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.useProgram(null);
    gl.bindVertexArray(null);
    gl.colorMask(true, true, true, true);
    for (const k of OFF) gl.disable(gl[k]);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.BROWSER_DEFAULT_WEBGL);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  }
}
// The next frame; a page in the background has no frames, there a timer goes on.
const frame = () =>
  new Promise<void>(done => {
    let id = 0;
    const t = setTimeout(() => {
      cancelAnimationFrame(id);
      done();
    }, 60);
    id = requestAnimationFrame(() => {
      clearTimeout(t);
      done();
    });
  });
// Waits until the graphics card has done its part. Resolves to the milliseconds that took.
function settled() {
  const from = performance.now(),
    sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) as WebGLSync;
  gl.flush();
  return new Promise<number>(done => {
    const look = () => {
      if (!gl || gl.isContextLost()) return done(0);
      if (gl.getSyncParameter(sync, gl.SYNC_STATUS) === gl.SIGNALED || performance.now() - from > 4000) {
        gl.deleteSync(sync);
        done(performance.now() - from);
      } else setTimeout(look, 1);
    };
    look();
  });
}
let listening = false;
/** Measures the answer of an idle graphics card, in time that is only waited away. */
async function listen() {
  if (!gl || listening) return; // `dispose` may have come while the last piece was drawn, and a throw here would leave `listening` on
  listening = true;
  const to = strips,
    ms = await settled();
  listening = false;
  if (ms) to.quiet(ms);
}
// How many rows of a pass fit into a few milliseconds here; learnt from every strip, so a fast computer soon takes a whole card at once.
let slice = 6;
/** Smaller pieces while something else has to move smoothly. */
const slices = (small: boolean) => {
  slice = small ? 2 : 6;
};
let queue: Promise<unknown> = Promise.resolve(),
  jobs = 0;
async function slowly(o: CardObject, w: number, h: number, job: number, idle?: () => boolean) {
  const gone = () => !gl || gl.isContextLost() || o.job !== job,
    have = () => has(o, w, h),
    budget = () => (idle?.() ? 2 : slice);
  if (gone()) return false;
  // Speculative work must not evict the current card or its back.
  if (idle?.()) {
    let bytes = 0;
    for (const k of SHADERS[o.style].keep) bytes += FORMAT[k as keyof typeof FORMAT][1] * w * h;
    for (const card of baked) bytes += card.buf?.bytes ?? 0;
    if (bytes > BUDGET) return false;
  }
  await warm(o.style, o.back);
  if (gone()) return false;
  if (have()) return true;
  // The graphics card has nothing of ours to do now: this is how long its answer alone takes.
  await Promise.all([frame(), listen()]);
  if (gone()) return false;
  const it = work(o, w, h);
  let ended = false,
    start = performance.now();
  try {
    for (;;) {
      if (gone()) return false;
      if (have()) return true;
      const n = aside(() => it.next());
      if (n.done) {
        ended = true;
        break;
      }
      const q = n.value;
      if (!q) {
        // Small drawing steps can share a frame. Leave room for the next
        // step, whose cost we don't know until it has run.
        if (performance.now() - start >= budget() / 2) {
          await frame();
          start = performance.now();
        }
        continue;
      }
      for (let y = 0; y < q.h; ) {
        const wanted = strips.rows(q.name, q.w, budget()),
          rows = Math.min(q.h - y, wanted);
        aside(() => pass(q, y, rows));
        // One strip per frame. Let the frame arrive while the GPU is busy
        // and finish the last strip as soon as its fence signals.
        const next = y + rows < q.h ? frame() : null;
        const ms = await settled();
        // A short remainder says little about how fast a full strip is.
        if (!y || rows >= wanted / 2) strips.record(q.name, q.w, rows, ms);
        y += rows;
        if (next) {
          void listen();
          await next;
        }
        if (gone()) return false;
        if (have()) return true;
      }
    }
    // The light pass once on a single pixel, so that its first real frame has nothing left to set up.
    if (!lit[o.style]) {
      lit[o.style] = true;
      aside(() => {
        const x = target(gl.RGBA8, 1, 1, gl.NEAREST),
          f = gl.createFramebuffer();
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, f);
        gl.framebufferTexture2D(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, x, 0);
        shine(o, 1, 1, [0, 0], true);
        gl.deleteFramebuffer(f);
        gl.deleteTexture(x);
      });
      await settled();
    }
    return have() && !gone();
  } finally {
    if (!ended && gl) aside(() => it.return(undefined));
  }
}
// Bakes a card ahead of its first frame in pieces of a few milliseconds, one card after another. Resolves to true when `render` at this size only has to light it; false if the card was freed on the way.
const has = (o: CardObject, w: number, h: number) => !!o.buf && baked.has(o) && o.buf.w === w && o.buf.h === h;
function prepare(o: CardObject, w: number, h: number, idle?: () => boolean): Promise<boolean> {
  const job = (o.job = ++jobs),
    run = queue.then(() => slowly(o, w, h, job, idle));
  queue = run.catch(() => {});
  return run;
}
// The light follows a strong lean only so far: past this the studio leaves the card and a hologram goes grey.
const glow = (t: number) => 0.5 * Math.tanh(t / 0.5);
// Where the eye is when nobody says so: in front of the card, which leans as it does on a page.
function facing([x, y]: Vec2): Vec3 {
  const a = -y * 0.19,
    b = x * 0.19,
    far = 2.6;
  return [-Math.cos(a) * Math.sin(b) * far, Math.sin(a) * far, Math.cos(a) * Math.cos(b) * far];
}
function shine(o: CardObject, w: number, h: number, tilt: Vec2, shadow: boolean, eye = facing(tilt)) {
  const U = program(o.style + ' light');
  common(U, o);
  gl.viewport(0, 0, w, h);
  gl.uniform2f(U('T'), tilt[0], tilt[1]);
  gl.uniform3f(U('E'), ...eye);
  gl.uniform1f(U('cast_'), shadow ? 1 : 0);
  gl.bindVertexArray(vao);
  for (const k of OFF) gl.disable(gl[k]);
  gl.colorMask(true, true, true, true);
  o.buf?.t.forEach((t, i) => {
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.uniform1i(U('g' + i), i);
  });
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.bindVertexArray(null);
}
// `eye`: where the eye is in the card's own axes, in card units; the front of the card is the plane z = 0. The card is drawn as seen from there, its thickness, holes and relief included, onto that plane, so the picture has to be turned by the same angles.
// Draws into the framebuffer bound at this moment, premultiplied alpha. Sets every piece of state it depends on. A card that was not prepared is baked here at once.
// `full`: the size the card is baked for, when it is drawn smaller than that for a while.
function render(
  o: CardObject,
  w: number,
  h: number,
  tilt: Vec2 = [0, 0],
  shadow = true,
  eye?: Vec3,
  [W, H]: Vec2 = [w, h],
) {
  if (!gl || gl.isContextLost()) return false;
  if (o.buf && !baked.has(o)) o.buf = null;
  if (!o.buf || o.buf.w !== W || o.buf.h !== H) bake(o, W, H);
  (o.buf as Baked | null as Baked).used = ++clock;
  shine(o, w, h, tilt, shadow, eye);
  return true;
}
// The same picture on a 2D canvas. False means nothing was drawn (the browser took the graphics context away): try again on the next frame.
function draw(o: CardObject, target: HTMLCanvasElement, tilt?: Vec2, shadow?: boolean, eye?: Vec3) {
  const w = target.width,
    h = target.height,
    area = cv.width * cv.height;
  if (cv.width < w || cv.height < h || area > w * h * 6) {
    cv.width = w;
    cv.height = h;
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  if (!render(o, w, h, tilt, shadow, eye)) return false;
  const x = pen(target);
  x.clearRect(0, 0, w, h);
  x.drawImage(cv, 0, cv.height - h, w, h, 0, 0, w, h);
  return true;
}
const free = rest;
// Everything the engine holds on the graphics card. `init` starts it again.
function dispose() {
  if (!gl) return;
  [...baked].forEach(rest);
  for (const k in progs) gl.deleteProgram(progs[k].p);
  gl.deleteShader(vs);
  gl.deleteBuffer(vbo);
  gl.deleteVertexArray(vao);
  if (own) gl.getExtension('WEBGL_lose_context')?.loseContext();
  progs = {};
  // Nothing may be drawn until the next `init`; work that is still waiting looks at this.
  gl = cv = undefined as never;
}

export { dispose, draw, free, glow, H, has, init, make, prepare, render, rest, slices, W, warm };
