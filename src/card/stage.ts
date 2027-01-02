// A page moves back, its blocks rearrange into the proportions of a card, and the card's material
// spreads over them. Everything the creation shows is a function of time, so it can be filmed frame by frame.
// Plain WebGL 2, one context for the page, the card and the small pictures. Nothing is drawn while nothing moves.
import { canvas as blank, pen } from '../engine/canvas';
import { clamp } from '../engine/core';
import { type CardObject, glow } from '../engine/objects';
import type { Tile, Vec2, Vec3 } from '../engine/types';
import { MAX, split } from './pieces';
import { createPress, feel, TAPS } from './press';
import { readback } from './readback';
import { CORNER, GLSL, PROGRAMS, RECAST, TIMES, WAYS } from './stage-shaders';

const H = 10,
  FOV = 42,
  D = H / 2 / Math.tan((FOV * Math.PI) / 360);
const unit = (v: number) => clamp(v, 0, 1),
  lerp = (a: number, b: number, t: number) => a + (b - a) * t,
  ss = (a: number, b: number, x: number) => {
    x = unit((x - a) / (b - a));
    return x * x * (3 - 2 * x);
  };
const ease = (p: number) => (p < 0.5 ? 8 * p ** 4 : 1 - (-2 * p + 2) ** 4 / 2);
// A picture for lists: how the light falls on it and where the eye is, in the card's own axes, as `render` takes it by itself.
const LIST: Vec2 = [0.12, 0.1],
  LIST_EYE: Vec3 = [
    -Math.cos(LIST[1] * 0.19) * Math.sin(LIST[0] * 0.19) * 2.6,
    -Math.sin(LIST[1] * 0.19) * 2.6,
    Math.cos(LIST[1] * 0.19) * Math.cos(LIST[0] * 0.19) * 2.6,
  ];
const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
// The whole page fits the whole card, in card units (the card is 1 by 1.2).
const IN = { x: -0.5, y: 0.6, w: 1, h: 1.2 };

type Uniforms = Record<string, [at: WebGLUniformLocation | null, type: number, sent?: number]>;
/** Draws a card into the framebuffer bound at this moment, as it is seen from `eye`: a point in the card's own axes, the card is 1 by 1.2. */
type Paint = (o: CardObject, w: number, h: number, tilt: Vec2, shadow: boolean, eye?: Vec3, full?: Vec2) => void;
interface Picture {
  t: WebGLTexture | null;
  f: WebGLFramebuffer;
  w: number;
  h: number;
}
interface Place {
  x: number;
  y: number;
  k: number;
  tx: number;
  ty: number;
  tk: number;
}
/** A card that somebody else carries: its middle and width in pixels, and how much it still looks like its picture in a list, from 1 to 0. */
export interface Carried {
  x: number;
  y: number;
  w: number;
  flat: number;
  /** Turned on top of its own tilt: about the upright axis and in the plane of the screen, radians. */
  turn?: number;
  roll?: number;
  /** Where it was a moment ago, the latest first: faint copies that make up its trail. */
  trail?: Carried[];
}
/** A card on the stage: where it lies, how it is tilted and its picture as last drawn. */
interface Slot {
  obj: CardObject | null;
  face: Picture;
  /** The same smaller, for a slow graphics card while the card moves. */
  low: Picture;
  /** The smaller one is the latest. */
  rough: boolean;
  lay: Place;
  tilt: [number, number];
  drawn: number[];
  /** Where it was seen from then. */
  from: Vec3;
  dirty: boolean;
  /** Width of the card in the units of the stage. */
  cu: number;
}
interface Page {
  tiles: ReturnType<typeof split>['tiles'];
  c0: Vec2;
}

export function createStage(canvas: HTMLCanvasElement, { readable = false, bare = false } = {}) {
  const context = canvas.getContext('webgl2', {
    alpha: bare,
    antialias: false,
    depth: false,
    stencil: false,
    preserveDrawingBuffer: readable,
    powerPreference: 'default',
  });
  if (!context) throw new Error('WebGL 2');
  const gl = context;
  const compile = (type: number, src: string) => {
    const s = gl.createShader(type) as WebGLShader;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  };
  // All of them are started at once, so the driver can compile them side by side; errors are read on first use.
  const P = Object.fromEntries(
    Object.entries(PROGRAMS).map(([n, [v, f]]) => {
      const p = gl.createProgram();
      gl.attachShader(p, compile(gl.VERTEX_SHADER, GLSL + CORNER + v));
      gl.attachShader(p, compile(gl.FRAGMENT_SHADER, GLSL + f));
      ['aFrom', 'aTo', 'aUv', 'aCut', 'aMore'].forEach((a, i) => gl.bindAttribLocation(p, i, a));
      gl.linkProgram(p);
      return [n, { p, at: null as Uniforms | null }];
    }),
  );
  const use = (n: keyof typeof PROGRAMS) => {
    const o = P[n];
    if (!o.at) {
      if (!gl.getProgramParameter(o.p, gl.LINK_STATUS))
        throw new Error(
          n +
            ': ' +
            (gl.getAttachedShaders(o.p) || []).map(s => gl.getShaderInfoLog(s)).join('') +
            gl.getProgramInfoLog(o.p),
        );
      const at: Uniforms = {};
      for (let i = gl.getProgramParameter(o.p, gl.ACTIVE_UNIFORMS) as number; i--; ) {
        const u = gl.getActiveUniform(o.p, i) as WebGLActiveInfo;
        at[u.name] = [gl.getUniformLocation(o.p, u.name), u.type];
      }
      o.at = at;
    }
    gl.useProgram(o.p);
    return o.at;
  };
  const empty = gl.createVertexArray(),
    tileVao = gl.createVertexArray(),
    tileBuf = gl.createBuffer(),
    STRIDE = 19,
    room = new Float32Array(MAX * STRIDE);
  gl.bindVertexArray(tileVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, tileBuf);
  gl.bufferData(gl.ARRAY_BUFFER, room.byteLength, gl.STATIC_DRAW);
  [4, 4, 4, 4, 3].forEach((n, i) => {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, n, gl.FLOAT, false, STRIDE * 4, i * 16);
    gl.vertexAttribDivisor(i, 1);
  });
  gl.bindVertexArray(null);

  const V = {
    uC0: [0, 0] as Vec2,
    uGrid: [0, 0],
    uRows: 0,
    uWay: 0,
    uDev: 1,
    uWide: 1,
    uWin: [0, 0.07, 0.86, 0.86],
    uBrick: [5, 6, 0],
    uPaper: [0.96, 0.95, 0.92],
    uFar: 4,
    'uRidge[0]': new Float32Array(5),
    uTake: 0,
    uCU: 5,
    uGo: 0,
    uWH: [16, 10],
    uMs: 0,
    uFade: 1,
    uClear: bare ? 1 : 0,
    uOut: 0,
    uTurn: new Float32Array(9),
    uShift: [0, 0, 0],
    uLens: [1, 1],
    uDesk: [0, 0, 0],
    uSh: [0, 0, 0, 0],
    uSo: [0, 0, 0, 0],
    uGlow: [1, 1, 1],
    uHit: [0, 0],
    uPhoto: 0,
    uClean: 1,
    uBare: 2,
    uFace: 0,
    uSkin: 0,
    uLast: 1,
    uTile: [0, 9, 0.2],
    'uTap[0]': new Float32Array(TAPS * 4),
  };
  const send = (at: Uniforms) => {
    for (const n in at) {
      const [l, t] = at[n],
        v = (V as Record<string, number | number[] | Float32Array>)[n];
      if (v === undefined) continue;
      if (typeof v === 'number') {
        // Each linked program keeps its own scalar uniforms between frames.
        if (at[n][2] === v) continue;
        at[n][2] = v;
        if (t === gl.FLOAT) gl.uniform1f(l, v);
        else gl.uniform1i(l, v);
      } else if (t === gl.FLOAT) gl.uniform1fv(l, v);
      else if (t === gl.FLOAT_VEC2) gl.uniform2fv(l, v);
      else if (t === gl.FLOAT_VEC3) gl.uniform3fv(l, v);
      else if (t === gl.FLOAT_VEC4) gl.uniform4fv(l, v);
      else gl.uniformMatrix3fv(l, false, v);
    }
  };
  const bind = (unit: number, t: WebGLTexture | null) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
  };
  const wrap = (min: number) => {
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, min],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
  };
  function upload(src: HTMLCanvasElement, k = 1) {
    // k: smaller copy where nothing sharp is left to see
    let c = src;
    if (k < 1) {
      c = blank(Math.round(src.width * k), Math.round(src.height * k));
      pen(c).drawImage(src, 0, 0, c.width, c.height);
    }
    const t = gl.createTexture();
    bind(0, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, gl.RGB, gl.UNSIGNED_BYTE, c);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    wrap(gl.LINEAR_MIPMAP_LINEAR);
    if (c !== src) c.width = 0;
    return t;
  }
  function sheet(o: Picture, w: number, h: number) {
    if (o.w === w && o.h === h) return;
    if (o.t) gl.deleteTexture(o.t);
    o.t = gl.createTexture();
    o.w = w;
    o.h = h;
    bind(0, o.t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
    wrap(gl.LINEAR);
    gl.bindFramebuffer(gl.FRAMEBUFFER, o.f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, o.t, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  // A card is drawn into its picture only when its tilt or design changes, then laid on the sheet.
  const slot = (): Slot => ({
    obj: null,
    face: { t: null, f: gl.createFramebuffer(), w: 0, h: 0 },
    low: { t: null, f: gl.createFramebuffer(), w: 0, h: 0 },
    rough: false,
    lay: { x: 0, y: 0, k: 0.64, tx: 0, ty: 0, tk: 0.64 },
    tilt: [0, 0],
    drawn: [9, 9],
    from: [0, 0, 1],
    dirty: true,
    cu: 5,
  });
  const release = (s: Slot) => {
    for (const p of [s.face, s.low]) {
      gl.deleteTexture(p.t);
      gl.deleteFramebuffer(p.f);
    }
  };

  // ---------- state ----------
  const main = slot();
  let vw = 1,
    vh = 1,
    W = 16,
    dpr = 1,
    page: Page | null = null,
    pics: WebGLTexture[] | null = null,
    veil = 1, // below 1 the cards are still appearing over the page
    recast = -1, // milliseconds since a new design began to form over the old one
    swing = 0, // what is left of a turn that was interrupted
    turned = 0,
    sharp = 1,
    quality = 1, // below 1 a moving card is lit in fewer pixels; at rest it always gets all of them
    finish = false,
    carried: Carried | null = null,
    steady = false, // the card does not lean after the pointer, only the light does
    loose = 1, // how much of the lean is left
    clock = 0, // `ms` of the last frame
    still = 0,
    paint: Paint = () => {};
  const want = { on: false, x: 0, y: 0 },
    press = createPress();
  function place() {
    // where every block of the page stands now and where it belongs on the card
    if (!page) return;
    const CU = V.uCU,
      { tiles: list, c0 } = page,
      far = Math.hypot(1, 1.2);
    list.forEach(({ kind, b: [, x, y, w, h] }, i) => {
      const aw = w * IN.w * CU * V.uWide,
        ah = h * IN.h * CU,
        sx = aw / (w * W),
        sy = ah / (h * H),
        s = kind ? Math.min(sx, sy) : Math.max(sx, sy),
        fw = w * W * s,
        fh = h * H * s,
        gw = Math.min(fw, aw),
        gh = Math.min(fh, ah),
        cu = gw / fw,
        cv = gh / fh,
        left = (1 - cu) / 2,
        top = (1 - cv) / 2;
      const tx = (IN.x + (x + w / 2) * IN.w) * CU * V.uWide,
        ty = (IN.y - (y + h / 2) * IN.h) * CU,
        d = Math.hypot(tx / CU - c0[0], ty / CU - c0[1]) / far;
      room.set(
        [
          (x + w / 2 - 0.5) * W,
          (0.5 - y - h / 2) * H,
          w * W,
          h * H,
          tx,
          ty,
          gw,
          gh,
          x,
          1 - y - h,
          x + w,
          1 - y,
          x + w * left,
          1 - y - h * (1 - top),
          x + w * (left + cu),
          1 - y - h * top,
          kind ? unit(d) : 0,
          kind ? (0.35 + (0.4 * ((i * 37) % 10)) / 10) * unit(Math.min(x, y, 1 - x - w, 1 - y - h) * 9) : 0,
          kind,
        ],
        i * STRIDE,
      );
    });
    gl.bindBuffer(gl.ARRAY_BUFFER, tileBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, room, 0, list.length * STRIDE);
  }
  // While the window is still changing its size the cards keep the pictures they have, only stretched a little.
  let held = false;
  function size(w: number, h: number, ratio: number, hold = false) {
    held = hold;
    vw = w;
    vh = h;
    dpr = Math.min(ratio || 1, 2);
    W = (H * w) / h;
    V.uWH = [W, H];
    const f = 1 / Math.tan((FOV * Math.PI) / 360);
    V.uLens = [(f * h) / w, f];
    const cw = Math.round(w * dpr * sharp),
      ch = Math.round(h * dpr * sharp);
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
    fit();
  }
  const width = (k: number) => Math.min((H * k) / 1.2, W * 0.84);
  /** Size of the picture of a card that takes the share `k` of the height. */
  function picture(k: number): Vec2 {
    const px = Math.max(160, Math.round((width(k) / H) * vh * dpr * sharp * 1.26 * 1.04));
    return [px, Math.round((px * 1.5) / 1.26)];
  }
  function fit() {
    main.cu = width(main.lay.tk);
    const [px, py] = picture(main.lay.tk),
      { face } = main;
    if (!(face.w && held) && (px > face.w || px < face.w * 0.5)) {
      sheet(face, px, py);
      main.dirty = true;
    }
    V.uCU = main.cu;
    still = 0;
    place();
  }
  // The old design while a new one forms over it: only its picture is needed. The second one is for a change that interrupts another.
  const pic = (): Picture => ({ t: null, f: gl.createFramebuffer() as WebGLFramebuffer, w: 0, h: 0 });
  let ghost = pic(),
    spare = pic();
  const under = { wide: 1 };
  function layGhost() {
    V.uOut = 1;
    send(use('card'));
    bind(0, ghost.t);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    V.uOut = 0;
  }
  // What can be seen of both designs at this moment becomes the old one.
  function merge() {
    const { uLens } = V;
    sheet(spare, main.face.w, main.face.h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, spare.f);
    gl.viewport(0, 0, spare.w, spare.h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindVertexArray(empty);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    pose(0, 0, 1, [0, 0, -1]);
    V.uLens = [1 / (0.63 * V.uCU), 1 / (0.75 * V.uCU)];
    V.uFade = 1;
    if (V.uTake < 1) layGhost();
    if (V.uTake > 0) layCard(main);
    V.uLens = uLens;
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    [ghost, spare] = [spare, ghost];
  }
  /** The new design is all there. */
  function settle() {
    recast = -1;
    for (const p of [ghost, spare]) {
      gl.deleteTexture(p.t);
      p.t = null;
      p.w = p.h = 0;
    }
  }
  function drop() {
    if (pics) for (const t of pics) gl.deleteTexture(t);
    pics = null;
  }
  /** `whole`: no card will be made of this page, so it is not taken apart. */
  function site(photo: HTMLCanvasElement, blocks: Tile[], desk: Vec3, whole: boolean) {
    drop();
    const c0: Vec2 = page?.c0 || [0, 0];
    if (whole) {
      page = { tiles: [], c0 };
      pics = [upload(photo)];
    } else {
      const s = split(photo, blocks);
      page = { tiles: s.tiles, c0 };
      pics = [upload(photo), upload(s.noText), upload(s.bare, 0.5)];
      s.noText.width = s.bare.width = 0;
    }
    V.uDesk = desk;
    still = 0;
  }
  function wear(o: CardObject) {
    const wide = V.uWide;
    main.obj = o;
    main.dirty = true;
    still = 0;
    look(o);
    if (page) page.c0 = V.uC0;
    if (V.uWide !== wide) place();
  }
  // What the shaders have to know about a card.
  function look(o: CardObject) {
    V.uC0 = o.c0 || [0, 0];
    V.uGrid =
      o.style === 'patch'
        ? [40, 40]
        : o.card.style === 'tile'
          ? [o.card.count, Math.round(o.card.count * 1.2) / 1.2]
          : [0, 0];
    if (o.style === 'tile') V.uTile = [o.V[0], o.V[1], o.V[5]];
    V.uRows = o.style === 'engraving' ? 64 : 0;
    V.uWay = WAYS[o.style] || 0;
    V.uWide = o.width || 1;
    if (o.window) V.uWin = o.window;
    if (V.uWay === 1) {
      const far = o.ridges?.length ? o.ridges.slice(0, 5) : [0.3, 0.12, -0.06, -0.24];
      V.uFar = far.length;
      V['uRidge[0]'] = new Float32Array(5).map((_, i) => far[i] ?? -1);
    }
    if (o.paper) V.uPaper = rgb(o.paper);
    if (o.bricks) V.uBrick = [...o.bricks, o.shifted ? 0.5 : 0];
    V.uGlow = rgb(o.pal.a).map(v => 0.35 + 0.65 * v);
  }
  const REACH = 1.2; // how far the card leans after the pointer
  const LEAN = 0.25; // the turn, in radians, for a tilt of one
  const DRIFT = 3; // seconds of slow drifting after the last movement, then the card lies still and nothing is drawn

  // Everything goes to its place fast at first and then slower. Returns how far it still had to go.
  function glide(l: Place, near: number) {
    let moving = 0;
    for (const a of ['x', 'y', 'k'] as const) {
      const goal = l[`t${a}`],
        d = goal - l[a];
      moving += Math.abs(d);
      l[a] = Math.abs(d) < 2e-4 ? goal : l[a] + d * near;
    }
    return moving;
  }
  function lean(s: Slot, x: number, y: number, q: number) {
    const [a, b] = s.tilt;
    s.tilt = [a + (x - a) * q, b + (y - b) * q];
    return Math.abs(s.tilt[0] - a) + Math.abs(s.tilt[1] - b);
  }
  /** Turned by `rx` and `ry`, then by `rz` on the screen, `size` times larger, at this point. */
  function pose(rx: number, ry: number, size: number, at: Vec3, rz = 0) {
    const cx = Math.cos(rx),
      sx = Math.sin(rx),
      cy = Math.cos(ry),
      sy = Math.sin(ry);
    V.uTurn.set([
      cy * size,
      sx * sy * size,
      -cx * sy * size,
      0,
      cx * size,
      sx * size,
      sy * size,
      -sx * cy * size,
      cx * cy * size,
    ]);
    if (rz) {
      const t = V.uTurn,
        c = Math.cos(rz),
        s = Math.sin(rz);
      for (let i = 0; i < 9; i += 3) {
        const [x, y] = [t[i], t[i + 1]];
        t[i] = c * x - s * y;
        t[i + 1] = s * x + c * y;
      }
    }
    V.uShift = at;
  }
  /** The viewer in the axes of a card that is `cu` wide and stands as `pose` left it. */
  function eye(cu: number, size: number): Vec3 {
    const t = V.uTurn,
      [x, y, z] = V.uShift,
      far = (i: number) => -(t[i] * x + t[i + 1] * y + t[i + 2] * z) / (size * size * cu);
    return [far(0), far(3), Math.max(far(6), 0.05)]; // edge on there is nothing to see, but the light must have a side to come from
  }
  function draw(s: Slot, x: number, y: number, from: Vec3) {
    const light: Vec2 = [clamp(x, -1.4, 1.4), clamp(y, -1.2, 1.2)],
      was = s.from,
      shift = Math.abs(from[0] / from[2] - was[0] / was[2]) + Math.abs(from[1] / from[2] - was[1] / was[2]),
      near = Math.abs(1 / from[2] - 1 / was[2]);
    if (
      !s.obj ||
      (!s.dirty &&
        !(finish && s.rough) &&
        Math.abs(light[0] - s.drawn[0]) + Math.abs(light[1] - s.drawn[1]) <= 0.0015 &&
        shift <= 0.002 &&
        near <= 0.004)
    )
      return;
    s.drawn = light;
    s.from = from;
    s.dirty = false;
    s.rough = quality < 1 && !finish;
    lightUp(s);
  }
  function lightUp(s: Slot) {
    const { w, h } = s.face,
      to = s.rough ? s.low : s.face;
    if (s.rough) sheet(to, Math.round(w * quality), Math.round(h * quality));
    gl.bindFramebuffer(gl.FRAMEBUFFER, to.f);
    gl.disable(gl.BLEND);
    paint(s.obj as CardObject, to.w, to.h, s.drawn as Vec2, false, s.from, [w, h]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  function layCard(s: Slot) {
    // Only a card that is all there answers a press.
    send(use(press.seen && recast < 0 && V.uTake >= 1 && V.uDev >= 1 ? 'press' : 'card'));
    bind(0, (s.rough ? s.low : s.face).t);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  function layPage() {
    if (!pics || !page) return;
    bind(1, pics[1] ?? pics[0]);
    bind(2, pics[2] ?? pics[0]);
    bind(0, pics[0]);
    send(use('ground'));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  /** How much larger or smaller than at rest the card is while it is made: drawn in, up to the eye, down on the desk with a short rebound. */
  function beat(ms: number) {
    const { gather, top, hit } = TIMES;
    if (ms < 200) return 0.022 * Math.sin((Math.PI * ms) / 200) ** 2; // the page takes a breath
    if (ms < gather) return -0.2 * ss(260, gather, ms);
    if (ms < top) return lerp(-0.2, 0.13, ss(gather, top, ms));
    if (ms < hit) return 0.13 * (1 - ((ms - top) / (hit - top)) ** 2);
    const t = (ms - hit) / 1000;
    return t < 0.8 ? -0.06 * Math.exp(-t * 8.5) * Math.sin(t * 24) : 0;
  }
  const spot = ({ x, y }: Carried): Vec3 => [(x / vw - 0.5) * W, (0.5 - y / vh) * H, -D],
    share = ({ w }: Carried) => w / ((main.cu / H) * vh);

  // ms: time since the start of the creation. dt: seconds since the last frame, for what follows the pointer.
  // Returns false when the next frame would look the same, so the caller can stop.
  function frame(ms: number, dt: number, now: number, calm: boolean): boolean {
    if (recast >= 0) {
      recast += dt * 1000;
      if (recast >= (V.uWay === 1 ? RECAST.end : V.uWay === 5 ? RECAST.turn[1] : RECAST.take[1])) settle();
    }
    const go = ease(unit((ms - TIMES.go[0]) / TIMES.go[1])),
      [from, long] = V.uWay === 5 ? TIMES.turn : TIMES.take,
      over = recast >= 0,
      // A new design over the old one starts a little ahead, so that there is no empty moment.
      take = over
        ? V.uWay === 5
          ? unit(recast / RECAST.turn[1])
          : unit(0.1 + (0.9 * recast) / RECAST.take[1])
        : unit((ms - from) / long),
      st = unit((ms - TIMES.settle[0]) / TIMES.settle[1]);
    const near = 1 - Math.exp(-dt * 9),
      { lay } = main,
      touch = feel(main.obj?.style ?? 'engraving', calm),
      pressing = press.step(dt, touch),
      body = press.body(touch);
    if (press.seen) {
      V.uSkin = touch.skin;
      V.uLast = touch.last;
      V['uTap[0]'] = press.sent();
    }
    let moving = glide(lay, near);
    const grown = lerp(0.95, 1, calm ? 1 : veil),
      k = (lay.k / lay.tk) * grown,
      forth = !calm && !carried && ms >= clock, // on the way back to the page there are no blows
      jolt = forth ? beat(ms) : 0,
      own = carried ? 1 - carried.flat : 1, // how much of its own depth and turn it has
      S = (carried ? share(carried) : lerp(1, k, go) * (1 + jolt)) * (1 - body.size * own);
    // Tilt: a short sway when the card lands, then the pointer, or a slow drift that dies away without one
    clock = ms;
    const am = st > 0 && st < 1 && !calm ? (1 - st) ** 2 : 0,
      idle = ss(0.55, 1, st),
      fade = calm ? 0 : 1 - ss(DRIFT * 0.5, DRIFT, still),
      to = want.on
        ? [want.x * REACH, want.y * REACH]
        : [Math.sin(now * 0.42) * 0.16 * fade, Math.cos(now * 0.33) * 0.1 * fade],
      q = 1 - Math.exp(-dt * (want.on ? 9 : 3));
    if (st >= 1 && !want.on && !over) still += dt;
    moving += lean(main, to[0] * idle, to[1] * idle, q);
    const free = steady ? 0 : 1;
    if (loose !== free) {
      loose = calm || Math.abs(free - loose) < 2e-3 ? free : loose + (free - loose) * (1 - Math.exp(-dt * 14));
      moving += Math.abs(free - loose);
    }
    const tx = main.tilt[0] + 0.95 * am * Math.sin(st * 9),
      ty = main.tilt[1] + 0.5 * am * Math.sin(st * 7.5 + 0.3);
    swing = Math.abs(swing) < 1e-3 ? 0 : swing * Math.exp(-dt * 14);
    // The gum insert is the back of the page: one sheet turns over once, nothing is mixed.
    const flip = V.uWay === 5 && main.obj && take < 1 ? take : 0,
      round = flip * flip * (3 - 2 * flip),
      half = !flip ? 0 : round < 0.5 ? Math.PI * round : Math.PI * (round - 1);
    if (over) turned = half;
    const recede = Math.sin(Math.PI * go) * (1 - go * 0.3),
      hop = Math.abs(Math.sin(half)) * (over ? 0.2 : 0.5),
      leant = LEAN * loose * (carried ? 1 : go), // the page itself always lies straight, however the card was tilted
      ry = (tx * leant + body.x + half + swing) * own + (carried?.turn ?? 0),
      rz = carried ? (carried.roll ?? 0) : forth && go < 1 ? -0.075 * Math.sin(Math.PI * go) ** 2 : 0,
      at: Vec3 = carried ? spot(carried) : [lay.x * W * go, lay.y * H * go, -recede * 2.1 + hop - D];
    V.uDev = over
      ? unit((recast - RECAST.develop[0]) / RECAST.develop[1])
      : unit((ms - TIMES.develop[0]) / TIMES.develop[1]);
    const taken = take >= 1 ? 1 : V.uWay === 5 ? +(round >= 0.5) : over ? take : 1 - (1 - take) ** 1.7;
    V.uMs = ms;
    const CU = main.cu * S,
      up = Math.max(0.1, 0.28 - body.size * 5) + recede * 1.5 + hop + Math.max(0, ms > TIMES.gather ? jolt : 0) * 6,
      hw = lerp(W, CU * (over ? lerp(under.wide, V.uWide, taken) : V.uWide), go) / 2,
      hh = lerp(H, CU * 1.2, go) / 2;
    V.uSh = [at[0] + up * 0.1, at[1] - up * 0.55, Math.max(0.05, hw * Math.abs(Math.cos(ry))) - 0.1, hh - 0.1];
    V.uSo = [0.25 + up * 0.9, 0.62 * ss(0, 0.25, go), at[0], rz]; // the shadow turns with the card
    const wave = (ms - TIMES.hit) / TIMES.wave;
    V.uHit = forth && !bare && wave > 0 && wave < 1 ? [1 - (1 - wave) ** 2.2, (1 - wave) ** 1.6] : [0, 0];
    const rx = (-recede * 0.3 - ty * leant - body.y) * own;
    if (take > 0) {
      pose(rx, ry, S, at, rz);
      const from = eye(main.cu, S);
      draw(
        main,
        lerp(LIST[0], glow(tx) + Math.sin(half) * (over ? 0.9 : 0), own),
        lerp(LIST[1], glow(ty), own),
        from.map((v, i) => lerp(LIST_EYE[i], v, own)) as Vec3,
      );
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.bindVertexArray(empty);
    gl.disable(gl.BLEND);
    V.uFade = 1;
    if (bare) {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    if (veil < 1) {
      V.uGo = V.uTake = 0;
      pose(0, 0, 1, [0, 0, -D]);
      layPage();
      gl.enable(gl.BLEND);
      gl.blendColor(0, 0, 0, veil);
      gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
    }
    if (go > 0) {
      send(use('back'));
      // Without a desk there is only the shadow, and nothing to work out away from it.
      if (bare) {
        const [x, y, a, b] = V.uSh,
          far = V.uSo[0] + 0.1,
          px = canvas.height / H,
          left = Math.floor((x - a - far + W / 2) * px),
          low = Math.floor((y - b - far + H / 2) * px);
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(left, low, Math.ceil((a + far) * 2 * px) + 2, Math.ceil((b + far) * 2 * px) + 2);
      }
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (bare) gl.disable(gl.SCISSOR_TEST);
    }
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    V.uFade = carried ? 1 : veil; // a card that is carried away stays whole while the desk goes
    V.uGo = go; // above zero the page has edges of its own
    V.uTake = taken;
    for (const [i, t] of [...(carried?.trail ?? []).entries()].reverse()) {
      V.uFade = 0.3 * (1 - i / (carried?.trail?.length ?? 1));
      pose(rx, ry, share(t), spot(t), t.roll);
      layCard(main);
    }
    V.uFade = carried ? 1 : veil;
    pose(rx, ry, S, at, rz);
    if (over) {
      if (taken < 1) layGhost();
    } else if (taken < 1 && pics && page) {
      layPage();
      const n = page.tiles.length;
      if (n) {
        send(use('tiles'));
        gl.bindVertexArray(tileVao);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
        gl.bindVertexArray(empty);
      }
    }
    if (taken > 0 && main.obj) layCard(main);
    gl.bindVertexArray(null);
    const more =
      ms < TIMES.settle[0] + TIMES.settle[1] ||
      recast >= 0 ||
      swing !== 0 ||
      pressing ||
      main.dirty ||
      moving > 4e-5 ||
      (!want.on && !calm && still < DRIFT);
    // One more frame when everything has come to rest: the card in all its pixels.
    finish = !more;
    return more || main.rough;
  }
  // Resolves when the graphics card has done everything asked of it so far.
  async function settled() {
    const done = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) as WebGLSync;
    gl.flush();
    while (!gl.isContextLost() && gl.clientWaitSync(done, 0, 0) === gl.TIMEOUT_EXPIRED)
      await new Promise(r => setTimeout(r, 8));
    gl.deleteSync(done);
  }
  // A slot is checked out until its fence completes. Keep just one between nearby captures.
  const transparent = new Float32Array(4);
  const allocate = (w: number, h: number) => ({
    picture: { t: null, f: gl.createFramebuffer(), w: 0, h: 0 } as Picture,
    store: gl.createBuffer(),
    bytes: new Uint8Array(w * h * 4),
    image: new ImageData(w, h),
  });
  type Capture = ReturnType<typeof allocate>;
  let cached: Capture | undefined,
    expiry: ReturnType<typeof setTimeout> | undefined,
    disposed = false;
  function discard(slot: Capture) {
    gl.deleteBuffer(slot.store);
    gl.deleteFramebuffer(slot.picture.f);
    gl.deleteTexture(slot.picture.t);
  }
  function expire() {
    if (cached) discard(cached);
    cached = undefined;
  }
  /** A flat picture for lists or the clipboard. */
  async function snapshot(o: CardObject, out: HTMLCanvasElement, full?: Vec2) {
    const { width: w, height: h } = out;
    clearTimeout(expiry);
    if (cached && (cached.picture.w !== w || cached.picture.h !== h)) expire();
    const slot = cached ?? allocate(w, h),
      { picture: s, store, bytes, image } = slot;
    const fresh = !cached;
    cached = undefined;
    let complete = false;
    try {
      sheet(s, w, h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, s.f);
      gl.disable(gl.BLEND);
      if (!fresh) gl.clearBufferfv(gl.COLOR, 0, transparent);
      paint(o, w, h, LIST, true, undefined, full);
      gl.bindFramebuffer(gl.FRAMEBUFFER, s.f);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, store);
      if (fresh) gl.bufferData(gl.PIXEL_PACK_BUFFER, bytes.length, gl.STREAM_READ);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, 0);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      await settled();
      if (disposed || gl.isContextLost()) return;
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, store);
      gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, bytes);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      readback(bytes, image);
      pen(out).putImageData(image, 0, 0);
      complete = true;
    } finally {
      if (!complete || cached) discard(slot);
      else {
        cached = slot;
        expiry = setTimeout(expire, 1500);
      }
    }
  }
  return {
    gl,
    frame,
    /** The browser has compiled the programs of the stage, so their first use does not hold up the page. */
    compiled: () =>
      gl.isContextLost() ||
      !gl.getExtension('KHR_parallel_shader_compile') ||
      Object.values(P).every(o => o.at || gl.getProgramParameter(o.p, 0x91b1)),
    /** Draws the first moment of the creation, which looks like the page itself, with everything that is used for the first time later on. */
    async rehearse() {
      frame(1, 0, 0, false);
      gl.bindVertexArray(empty);
      gl.enable(gl.BLEND);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(0, 0, 1, 1);
      send(use('card'));
      bind(0, pics?.[0] ?? null);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.disable(gl.SCISSOR_TEST);
      gl.bindVertexArray(null);
      frame(1, 0, 0, false);
      await settled();
    },
    size,
    site,
    snapshot,
    face: (): Vec2 => [main.face.w, main.face.h],
    dropPage: drop,
    /** Where the card is at this moment: its middle and width, pixels. */
    whereabouts: () => ({
      x: (main.lay.x + 0.5) * vw,
      y: (0.5 - main.lay.y) * vh,
      w: ((main.cu / H) * vh * main.lay.k) / main.lay.tk,
    }),
    /** The card follows this place until it is given back with nothing. */
    carry(c: Carried | null) {
      carried = c;
      still = 0;
    },
    /** The new design forms in place, over the old one, the way its material does. */
    recast(o: CardObject) {
      if (main.rough && main.obj && recast < 0) {
        main.rough = false;
        lightUp(main);
      }
      if (recast >= 0) {
        merge();
        swing += turned;
        turned = 0;
      } else [main.face, ghost] = [ghost, main.face];
      press.blind();
      under.wide = V.uWide;
      sheet(main.face, ghost.w, ghost.h);
      wear(o);
      recast = 0;
    },
    /** A design that is still forming is all there at once. */
    settle() {
      if (recast >= 0) settle();
    },
    busy: () => recast >= 0,
    moves: () => recast >= 0 || (['x', 'y', 'k'] as const).some(a => main.lay[a] !== main.lay[`t${a}`]),
    /** The colour of light that goes with the card, for the page around the stage. */
    glow: () => `rgb(${V.uGlow.map(v => Math.round(v * 255)).join(' ')})`,
    /** From 0, only the page, to 1, only the card on the desk. */
    veil(v: number) {
      veil = v;
    },
    change(o: CardObject) {
      wear(o);
    },
    /** Nothing on the stage. */
    empty() {
      if (recast >= 0) settle();
      swing = 0;
      press.clear();
      main.obj = null;
      main.tilt = [0, 0];
      main.dirty = true;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.clearColor(0, 0, 0, bare ? 0 : 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
    },
    painter(fn: Paint) {
      paint = fn;
    },
    layout(x: number, y: number, k: number, jump = false) {
      Object.assign(main.lay, { tx: x, ty: y, tk: k });
      if (jump) Object.assign(main.lay, { x, y, k });
      fit();
    },
    wake() {
      still = 0;
    },
    /** Where the pointer is, from -1 to 1; nothing when it has left. False: it was there already. */
    point(at?: Vec2) {
      if (at && want.on && want.x === clamp(at[0], -1, 1) && want.y === clamp(at[1], -1, 1)) return false;
      want.on = !!at;
      still = 0;
      if (at) {
        want.x = clamp(at[0], -1, 1);
        want.y = clamp(at[1], -1, 1);
      }
      return true;
    },
    /** A finger on the card, in pixels from the corner of the canvas. False: the card is not there, or is on its way. */
    press(px: number, py: number) {
      if (!main.obj || (carried && carried.flat > 0)) return false;
      // Where the ray through that pixel meets the card as it stands now.
      const t = V.uTurn,
        [sx, sy, sz] = V.uShift,
        X = (px / vw - 0.5) * W,
        Y = (0.5 - py / vh) * H,
        // The ray is (X, Y, -D) times something, so both of these are zero on it.
        row = (i: number) => [t[i] * D + t[i + 2] * X, t[i + 1] * D + t[i + 2] * Y],
        [a, c] = row(0),
        [b, d] = row(3),
        [e, f] = [-(sx * D + sz * X), -(sy * D + sz * Y)],
        det = a * d - b * c;
      if (Math.abs(det) < 1e-6) return false;
      const x = (e * d - b * f) / det / main.cu,
        y = (a * f - e * c) / det / main.cu;
      if (Math.abs(x) > 0.5 * V.uWide || Math.abs(y) > 0.6) return false;
      press.down(x, y, recast < 0);
      still = 0;
      return true;
    },
    release: press.up,
    /** The other side comes up: what was pressed is out of sight. */
    unpress: press.clear,
    /** On: the card lies straight to be written on, and the pointer moves only the light. */
    steady(on: boolean, now = false) {
      steady = on;
      if (now) loose = on ? 0 : 1;
      still = 0;
    },
    /** The share of its pixels, in one direction, that a moving card is lit in. */
    quality(q: number) {
      quality = q;
    },
    sharpness(s: number) {
      sharp = s;
      main.face.w = 0;
      size(vw, vh, dpr);
    },
    dispose() {
      disposed = true;
      clearTimeout(expiry);
      expire();
      drop();
      release(main);
      settle();
      canvas.width = canvas.height = 1;
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
