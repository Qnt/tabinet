// Draw visible cards in batches. Small textures cover the viewport and nearby rows, sharp textures cover large cards.
import { STOCK } from './stock';

/** Sizes of the pictures, pixels. A picture shows the card with room for its shadow: 1.26 by 1.5 card widths. */
export const SMALL = [168, 200] as const,
  SHARP = [420, 500] as const;
export const WIDE = 1.26;
/** The folder of a pack, in card widths: half its width, how far its back reaches above and below the middle and how far it comes up
 * when the folder opens. Its tab stands on the left of its top edge. `lid`: how far the clear front reaches above the middle. */
export const FOLDER = { wide: 0.535, top: 0.625, low: 0.635, rise: 0.08, lid: 0.612 } as const;
/** Size of the picture with the words of a tab, pixels, and how many there can be. */
export const WORDS = [512, 128] as const,
  MOST_WORDS = 160;
/** Frosted glass, as `blur(20px) saturate(1.7)` would make it: how much smaller its picture is than the page, and the blur in its pixels. */
const FROST = 4,
  BLUR = 20 / FROST;
const RATIO = 1.5 / 1.26,
  STRIDE = 12,
  MOST = 3000;

export type Painter = NonNullable<ReturnType<typeof createPainter>>;

const HEAD = '#version 300 es\nprecision highp float; precision highp sampler2DArray;\n';
const PLACE = `uniform vec2 view; const vec2 Q[4] = vec2[4](vec2(0., 0.), vec2(1., 0.), vec2(0., 1.), vec2(1., 1.));
vec4 place(vec2 at, vec2 q, float turn, float w) { float c = cos(turn), s = sin(turn); q = at + vec2(q.x * c - q.y * s, q.x * s + q.y * c) / w; return vec4((q.x / view.x * 2. - 1.) * w, (1. - q.y / view.y * 2.) * w, 0., w); }`;
// a: middle, width of the picture, turn. A card: b is its small layer, sharp layer, share of the sharp one, opacity; c is minus how far it is out of focus,
// lean to the sides, lean up and down, 1 when its shadow is left out.
// The back of a folder: a is that of its top card, b its color and opacity; c is 1 without words or 2 and the layer of its words, plus how far
// it has come up (up to 0.99); then the lean; then the height of the tab plus a thousand times its width.
// Its clear front: a is the same, b the small layer of the card that is seen through it (or -1), its color as one number, how far it is open and
// its opacity; c is 1000, then the lean.
const CARD_VERTEX = `layout(location=0) in vec4 a; layout(location=1) in vec4 b; layout(location=2) in vec4 c; ${PLACE}
out vec2 uv; flat out float width_; flat out vec4 k; flat out vec4 m;
void main() { width_ = a.z; uv = Q[gl_VertexID]; if (c.x > .5) uv.y = uv.y * 1.5 - .25; k = b; m = c; vec2 q = (uv - .5) * vec2(a.z, a.z * ${RATIO}); gl_Position = place(a.xy, q, a.w, 1. + dot(uv - .5, c.yz)); }`;
// A small collection can stay in the first bank. The second keeps the original cache limit.
const FIRST = 16;
const CARD_FRAGMENT = `in vec2 uv; flat in float width_; uniform sampler2D fibers; flat in vec4 k; flat in vec4 m; uniform sampler2DArray small, sharp, extra, words; uniform float rough; out vec4 o;
float box(vec2 p, vec2 to, float r) { vec2 d = abs(p) - to + r; return length(max(d, 0.)) + min(max(d.x, d.y), 0.) - r; }
// A sheet of card with a tab on the left of its top edge; the inner corner between them is round too.
float sheet(vec2 p, float wide, float tab) {
  const float X = ${FOLDER.wide}, T = ${FOLDER.top}, L = ${FOLDER.low}, K = .07;
  vec2 to = vec2(wide, tab + .1) * .5;
  float a = box(p - vec2(0., (L - T) * .5), vec2(X, (L + T) * .5), .045), b = box(p - vec2(to.x - X, to.y - T - tab), to, .05), h = max(K - abs(a - b), 0.) / K;
  return max(min(a, b) - h * h * K * .25, abs(p.x) - X);
}
vec4 back() {
  float up = fract(m.x) / .99, layer = floor(m.x) - 2., tab = fract(m.w), wide = floor(m.w) / 1000.;
  vec2 p = (uv - .5) * vec2(1.26, 1.5); float px = fwidth(p.y); p.y += ${FOLDER.rise} * up;
  vec3 c = k.rgb; bool pale = dot(c, vec3(.3, .6, .1)) > .5;
  float d = sheet(p, wide, tab), on = smoothstep(px, -px, d);
  vec2 q = vec2((p.x + ${FOLDER.wide}) / ${(FOLDER.wide * 2).toFixed(2)}, (p.y + ${FOLDER.top} + tab) / tab);
  float word = layer < 0. || q.y < 0. || q.y > 1. ? 0. : texture(words, vec3(q, layer)).r;
  vec2 paperAt = (p + vec2(${FOLDER.wide}, ${FOLDER.top})) * width_ / (1.26 * ${STOCK.toFixed(1)});
  vec4 fiber = texture(fibers, paperAt);
  c = fiber.rgb + c * (1. - fiber.a);
  // The upper edge catches a little light.
  vec3 one = c + (pale ? .05 : .07) * smoothstep(px * 2.5, 0., abs(d + px * 1.5)) * smoothstep(0., -.1, p.y + ${FOLDER.top - 0.05});
  one = mix(one, pale ? k.rgb * vec3(.19, .15, .13) : mix(k.rgb, vec3(1., .97, .94), .94), word);
  float shade = smoothstep(.06, -.045, sheet(p - vec2(0., .022), wide, tab)) * .3;
  return vec4(min(one, 1.), 1.) * on + vec4(0., 0., 0., shade) * (1. - on);
}
// The front is a frosted plastic sheet that turns towards the eye on its lower edge. Cards that lie right under it are milky and a little soft.
vec4 lid(vec2 at) {
  const float X = ${FOLDER.wide}, T = ${FOLDER.lid}, L = ${FOLDER.low}, FAR = 7.;
  vec2 p = (uv - .5) * vec2(1.26, 1.5); float f = 1.12 * k.z, sn = sin(f), s = L - p.y, r = s / (cos(f) + s * sn / FAR);
  vec2 q = vec2(p.x * (1. - r * sn / FAR), L - r);
  float d = box(q - vec2(0., (L - T) * .5), vec2(X, (L + T) * .5), .045), cut = .1 - length(q - vec2(0., -T - .012)), h = max(.05 - abs(d - cut), 0.) / .05;
  d = max(d, cut) + h * h * .0125; // the notch for a finger
  float px = fwidth(d), on = smoothstep(px, -px, d);
  // Under the pointer the plastic lies closer to the eye and clears a little.
  float clear = smoothstep(0., .15, k.z); vec4 t = vec4(0.);
  if (k.x > -.5 && on > 0.) {
    float level = max(0., log2(at.x * ${SMALL[0].toFixed(1)})) + .5, wide = .012 * (1. - .4 * clear);
    t = textureLod(small, vec3(uv, k.x), level) * 2.;
    for (int i = 0; i < 8; i++) { float w = float(i) * .7854; t += textureLod(small, vec3(uv + vec2(cos(w), sin(w) * ${(1 / RATIO).toFixed(3)}) * wide * (i % 2 == 0 ? 1. : .6), k.x), level); }
    t *= .1;
  }
  vec3 ink = vec3(floor(k.y / 16384.), mod(floor(k.y / 128.), 128.), mod(k.y, 128.)) / 127.;
  float milk = .3 + .1 * smoothstep(-T, L, q.y) - .12 * clear;
  vec4 o = t * (.6 - .35 * clear);
  if (m.w > .5) return o * on;
  o = vec4(ink * milk, milk) + o * (1. - milk);
  // Light: a clean cut edge, a seam along the welded sides, and a sheen on the upper part.
  float edge = smoothstep(px * 2.6, 0., abs(d + px * 1.4)), seam = smoothstep(px * 1.6, 0., abs(d + .026)) * smoothstep(-T + .02, -T + .1, q.y);
  float glow = .5 * edge * smoothstep(L, -T, q.y) + .14 * edge + .16 * seam + .07 * smoothstep(.45, -T, q.y - q.x * .3);
  o = vec4(vec3(1., .99, .97), 1.) * glow + o * (1. - glow);
  float below = smoothstep(.05, -.03, d + .012) * (.13 + .12 * k.z) * step(abs(q.x), X + .02);
  return o * on + vec4(0., 0., 0., below) * (1. - on);
}
void main() {
  vec2 step_ = fwidth(uv);
  if (m.x > 999.) { o = lid(step_) * k.a; return; }
  if (m.x > .5) { o = back() * k.a; return; }
  float fine = k.z * (1. - rough); vec4 t = vec4(0.); if (fine < 1.) t = texture(small, vec3(uv, k.x), -m.x * 2.6); if (fine > 0.) {
    vec4 detail = k.y < ${FIRST}. ? texture(sharp, vec3(uv, k.y)) : texture(extra, vec3(uv, k.y - ${FIRST}.));
    t = mix(t, detail, fine);
  }
  float shine = dot(uv - .5, m.yz) * 1.1; t *= mix(1., smoothstep(.72, .97, t.a), m.w); t.rgb += t.a * max(shine, 0.) * smoothstep(.9, 1., t.a); t.rgb *= 1. + min(shine, 0.);
  o = t * k.w;
}`;
const PLATE_VERTEX = `${PLACE} uniform vec4 at; uniform float soft; out vec2 q;
void main() { q = (Q[gl_VertexID] - .5) * (at.zw + soft * 4.); gl_Position = place(at.xy, q, 0., 1.); }`;
const PLATE_FRAGMENT = `in vec2 q; uniform vec4 at, ink; uniform float px, round_, soft, edge, stock; uniform sampler2D fibers; out vec4 o;
void main() { float R = min(round_, min(at.z, at.w) * .5); vec2 d = abs(q) - at.zw * .5 + R; float r = length(max(d, 0.)) + min(max(d.x, d.y), 0.) - R;
  vec4 c = ink; if (stock > 0.) { vec4 t = texture(fibers, (q + at.zw * .5) / ${STOCK.toFixed(1)}); c = t * ink.a + c * (1. - t.a); }
  o = c * (soft > 0. ? pow(1. - smoothstep(-soft, soft * 2., r), 2.) : clamp(.5 - r * px, 0., 1.)); if (edge > 0.) o *= clamp(.5 + (r + edge) * px, 0., 1.); }`;

// One direction of the blur. Pairs of pixels are read at once, between them.
const SCREEN_VERTEX =
  'void main() { gl_Position = vec4(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1., 0., 1.); }';
// Raking light on album paper. Keep the tooth fixed to the surface as cards move over it.
const PAPER_FRAGMENT = `uniform vec3 base; uniform vec2 size; out vec4 o;
void main() {
  vec2 p = gl_FragCoord.xy / size;
  float across = p.x * .76 + (1. - p.y) * .44;
  float light = 1. - smoothstep(.12, 1.13, across);
  float shade = smoothstep(.28, .65, across) - smoothstep(.59, .94, across);
  vec3 h = fract(gl_FragCoord.xyx * vec3(.1031, .1030, .0973));
  h += dot(h, h.yzx + 33.33);
  float grain = fract((h.x + h.y) * h.z) - .5;
  vec3 sun = mix(vec3(26., 20., 15.), vec3(29., 29., 27.), step(.5, base.r));
  o = vec4(base + (sun * (light - .46) - 5. * shade + grain * mix(7., 10., step(.5, base.r))) / 255., 1.);
}`;
const BLUR_FRAGMENT = `uniform sampler2D from; uniform vec2 way; out vec4 o;
void main() { vec2 px = 1. / vec2(textureSize(from, 0)), at = gl_FragCoord.xy * px; vec3 c = texture(from, at).rgb; float all = 1.;
  for (float i = 1.; i < ${(BLUR * 3).toFixed(1)}; i += 2.) { float a = exp(-i * i / ${(2 * BLUR * BLUR).toFixed(1)}), b = exp(-(i + 1.) * (i + 1.) / ${(2 * BLUR * BLUR).toFixed(1)}); vec2 d = way * px * (i + b / (a + b)); c += (a + b) * (texture(from, at + d).rgb + texture(from, at - d).rgb); all += 2. * (a + b); }
  o = vec4(c / all, 1.); }`;
// Frosted all over and tinted, so that words can be read on it. The line around it comes from the style sheet.
const GLASS_FRAGMENT = `in vec2 q; uniform vec4 at, tint; uniform float px, round_, share; uniform sampler2D from; out vec4 o;
void main() { float R = min(round_, min(at.z, at.w) * .5); vec2 d = abs(q) - at.zw * .5 + R; float r = length(max(d, 0.)) + min(max(d.x, d.y), 0.) - R;
  vec3 c = texture(from, vec2(q.x, -q.y) / at.zw + .5).rgb; c = clamp(mix(vec3(dot(c, vec3(.213, .715, .072))), c, 1.7), 0., 1.);
  o = vec4(mix(c, tint.rgb, tint.a), 1.) * share * clamp(.5 - r * px, 0., 1.); }`;

/** A piece of glass over the cards. The page lays the buttons on it. */
export interface Glass {
  x: number;
  y: number;
  w: number;
  h: number;
  round: number;
  /** Opacity. */
  a: number;
}

/** A rounded rectangle: under the cards or, with `soft`, a shadow. */
export interface Plate {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Red, green, blue, opacity. */
  ink: readonly number[];
  round: number;
  soft?: number;
  /** Only a line this wide along the edge, from the inside. */
  edge?: number;
  /** Of textured paper. */
  stock?: boolean;
}

/** What is drawn together: the plates, then the cards from this number up to that of the next layer. */
export interface Layer {
  plates: Plate[];
  cards: number;
}

/** `room`: how many different pictures there may be at first; it grows by itself. */
export function createPainter(canvas: HTMLCanvasElement, room: number, sharps: number) {
  const context = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: 'default',
  });
  if (!context) return null;
  const gl = context,
    limit = gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS) as number;
  function build(vertex: string, fragment: string) {
    const p = gl.createProgram(),
      all = [
        [gl.VERTEX_SHADER, vertex],
        [gl.FRAGMENT_SHADER, fragment],
      ].map(([type, source]) => {
        const s = gl.createShader(type as number) as WebGLShader;
        gl.shaderSource(s, HEAD + source);
        gl.compileShader(s);
        gl.attachShader(p, s);
        return s;
      });
    gl.linkProgram(p);
    const at: Record<string, WebGLUniformLocation | null> = {};
    return {
      p,
      u: (n: string) => (at[n] ??= gl.getUniformLocation(p, n)),
      check() {
        if (!gl.getProgramParameter(p, gl.LINK_STATUS))
          throw new Error(all.map(s => gl.getShaderInfoLog(s)).join('\n'));
        for (const s of all) gl.deleteShader(s);
      },
    };
  }
  const cards = build(CARD_VERTEX, CARD_FRAGMENT),
    plate = build(PLATE_VERTEX, PLATE_FRAGMENT),
    blur = build(SCREEN_VERTEX, BLUR_FRAGMENT),
    paper = build(SCREEN_VERTEX, PAPER_FRAGMENT),
    glass = build(PLATE_VERTEX, GLASS_FRAGMENT);
  // Submit all links before the first blocking status check.
  for (const program of [cards, plate, blur, glass, paper]) program.check();
  function array(w: number, h: number, layers: number, levels: number, format: number = gl.RGBA8) {
    const t = gl.createTexture(),
      A = gl.TEXTURE_2D_ARRAY;
    gl.bindTexture(A, t);
    gl.texStorage3D(A, levels, format, w, h, layers);
    gl.texParameteri(A, gl.TEXTURE_MIN_FILTER, levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(A, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(A, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  const capacity = Math.min(room, limit),
    banks = [array(...SMALL, capacity, 6)],
    bankOf = new Uint16Array(MOST);
  let sharp: WebGLTexture | undefined, extra: WebGLTexture | undefined, words: WebGLTexture | undefined;
  // A transparent pixel until the paper is ready.
  const fibers = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, fibers);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  const data = new Float32Array(STRIDE * MOST);
  function vertices(source: Float32Array, size: number) {
    const vao = gl.createVertexArray(),
      vbo = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, source.byteLength, gl.DYNAMIC_DRAW);
    for (let i = 0; i < size / 4; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribDivisor(i, 1);
    }
    gl.bindVertexArray(null);
    return { vao, vbo, size };
  }
  const cardData = vertices(data, STRIDE),
    empty = gl.createVertexArray();
  // Smaller copies of one layer only: `generateMipmap` would make them for all the layers again, and that is a pause.
  const above = gl.createFramebuffer(),
    below = gl.createFramebuffer();
  function mip(t: WebGLTexture, layer: number, [w, h]: readonly [number, number], levels: number) {
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, above);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, below);
    for (let i = 1; i < levels; i++) {
      gl.framebufferTextureLayer(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, t, i - 1, layer);
      gl.framebufferTextureLayer(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, t, i, layer);
      gl.blitFramebuffer(
        ...[0, 0, w >> (i - 1), h >> (i - 1)],
        ...[0, 0, w >> i, h >> i],
        gl.COLOR_BUFFER_BIT,
        gl.LINEAR,
      );
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  /** Two small pictures, the blur goes from one to the other and back. */
  const mist = [0, 1].map(() => ({ t: null as WebGLTexture | null, f: gl.createFramebuffer(), w: 0, h: 0 }));
  function room_(w: number, h: number) {
    for (const o of mist) {
      if (o.w === w && o.h === h) continue;
      gl.deleteTexture(o.t);
      o.t = gl.createTexture();
      o.w = w;
      o.h = h;
      gl.bindTexture(gl.TEXTURE_2D, o.t);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
      for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.MIRRORED_REPEAT);
      gl.bindFramebuffer(gl.FRAMEBUFFER, o.f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, o.t, 0);
    }
  }
  let W = 1,
    H = 1,
    D = 1,
    plain = false,
    ground: readonly number[] = [1, 1, 1],
    tint: readonly number[] = [1, 1, 1, 0.6];

  function put(t: WebGLTexture, layer: number, source: TexImageSource, w: number, h: number) {
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, !(source instanceof ImageBitmap));
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, w, h, 1, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  }
  function draw(v: typeof cardData, from: number, to: number) {
    if (to <= from) return;
    gl.bindVertexArray(v.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, v.vbo);
    for (let i = 0; i < v.size / 4; i++)
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, v.size * 4, from * v.size * 4 + i * 16);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, to - from);
  }
  function plates(list: readonly Plate[], px = D) {
    if (!list.length) return;
    gl.useProgram(plate.p);
    gl.bindVertexArray(empty);
    gl.uniform2f(plate.u('view'), W, H);
    gl.uniform1f(plate.u('px'), px);
    for (const { x, y, w, h, ink, round, soft = 0, edge = 0, stock = false } of list) {
      const [r, g, b, a] = ink;
      gl.uniform4f(plate.u('at'), x + w / 2, y + h / 2, w, h);
      gl.uniform4f(plate.u('ink'), r * a, g * a, b * a, a);
      gl.uniform1f(plate.u('round_'), round);
      gl.uniform1f(plate.u('soft'), soft);
      gl.uniform1f(plate.u('edge'), edge);
      gl.uniform1f(plate.u('stock'), stock ? 1 : 0);
      if (stock) {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, fibers);
        gl.uniform1i(plate.u('fibers'), 0);
      }
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  }
  return {
    /** Twelve numbers for each card or part of a folder, see CARD_VERTEX. */
    data,
    STRIDE,
    MOST,
    size(w: number, h: number, ratio: number) {
      W = w;
      H = h;
      D = ratio;
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
    },
    ground(rgb: readonly number[], solid: boolean) {
      plain = solid;
      ground = rgb;
    },
    /** What the glass is coloured with: red, green, blue, opacity. */
    tint(rgba: readonly number[]) {
      tint = rgba;
    },
    capacity,
    small(layer: number, source: TexImageSource) {
      // Only exceptionally large viewports need more than one bank.
      const bank = Math.floor(layer / capacity),
        local = layer % capacity;
      const texture = (banks[bank] ??= array(...SMALL, capacity, 6));
      put(texture, local, source, ...SMALL);
      mip(texture, local, SMALL, 6);
    },
    sharp(layer: number, source: TexImageSource) {
      if (layer < FIRST) put((sharp ??= array(...SHARP, FIRST, 1)), layer, source, ...SHARP);
      else put((extra ??= array(...SHARP, sharps - FIRST, 1)), layer - FIRST, source, ...SHARP);
    },
    /** The words of a tab, white on black. */
    words(layer: number, source: TexImageSource) {
      words ??= array(...WORDS, MOST_WORDS, 4, gl.R8);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, words);
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, ...WORDS, 1, gl.RED, gl.UNSIGNED_BYTE, source);
      mip(words, layer, WORDS, 4);
    },
    /** The paper of the folder back and opened sheet. */
    stock(source: ImageData) {
      gl.bindTexture(gl.TEXTURE_2D, fibers);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    },
    /** `n` cards and folders, layer upon layer, and glass over them. */
    frame(n: number, layers: readonly Layer[], panes: readonly Glass[] = []) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindVertexArray(null);
      if (banks.length > 1) {
        let bank = 0;
        for (let i = 0; i < n; i++) {
          const start = i * STRIDE;
          if ((data[start + 8] <= 0.5 || data[start + 8] > 999) && data[start + 4] >= 0) {
            const layer = data[start + 4];
            bank = Math.floor(layer / capacity);
            data[start + 4] = layer % capacity;
          }
          bankOf[i] = bank;
        }
      }
      if (n) {
        gl.bindBuffer(gl.ARRAY_BUFFER, cardData.vbo);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, n * STRIDE);
      }
      const deal = (from: number, to: number, rough: number) => {
        if (to <= from) return;
        gl.useProgram(cards.p);
        // Unused samplers still need a complete texture.
        gl.activeTexture(gl.TEXTURE4);
        gl.bindTexture(gl.TEXTURE_2D, fibers);
        gl.uniform1i(cards.u('fibers'), 4);
        gl.activeTexture(gl.TEXTURE3);
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, extra ?? banks[0]);
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, words ?? banks[0]);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, sharp ?? banks[0]);
        gl.activeTexture(gl.TEXTURE0);

        gl.uniform1i(cards.u('small'), 0);
        gl.uniform1i(cards.u('sharp'), 1);
        gl.uniform1i(cards.u('words'), 2);
        gl.uniform1i(cards.u('extra'), 3);
        gl.uniform2f(cards.u('view'), W, H);
        gl.uniform1f(cards.u('rough'), rough);
        while (from < to) {
          const bank = bankOf[from];
          let end = from + 1;
          if (banks.length === 1) end = to;
          else while (end < to && bankOf[end] === bank) end++;
          gl.bindTexture(gl.TEXTURE_2D_ARRAY, banks[bank]);
          draw(cardData, from, end);
          from = end;
        }
      };
      const all = (px: number) => {
        // The small, blurred copy under the controls needs only the average paper color.
        if (plain || px !== D) {
          gl.clearColor(ground[0], ground[1], ground[2], 1);
          gl.clear(gl.COLOR_BUFFER_BIT);
        } else {
          gl.disable(gl.BLEND);
          gl.useProgram(paper.p);
          gl.bindVertexArray(empty);
          gl.uniform3fv(paper.u('base'), ground);
          gl.uniform2f(paper.u('size'), canvas.width, canvas.height);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
          gl.enable(gl.BLEND);
        }
        layers.forEach((l, i) => {
          plates(l.plates, px);
          deal(l.cards, layers[i + 1]?.cards ?? n, px === D ? 0 : 1);
        });
      };
      // What lies under the glass is drawn once more, very small, and blurred there. The style sheet's own blur would
      // make the browser read the whole canvas back on every frame, which phones do slowly.
      const seen = panes.filter(p => p.a > 0.004 && p.w > 1 && p.h > 1);
      for (const [i, p] of seen.entries()) {
        const w = Math.ceil(p.w / FROST),
          h = Math.ceil(p.h / FROST);
        gl.activeTexture(gl.TEXTURE0);
        room_(w, h);
        gl.bindFramebuffer(gl.FRAMEBUFFER, mist[0].f);
        gl.viewport(
          Math.round(-p.x / FROST),
          Math.round((p.y + p.h - H) / FROST),
          Math.round(W / FROST),
          Math.round(H / FROST),
        );
        all(1 / FROST);
        gl.disable(gl.BLEND);
        gl.viewport(0, 0, w, h);
        gl.useProgram(blur.p);
        gl.bindVertexArray(empty);
        gl.activeTexture(gl.TEXTURE0);
        gl.uniform1i(blur.u('from'), 0);
        for (const k of [0, 1]) {
          gl.bindFramebuffer(gl.FRAMEBUFFER, mist[1 - k].f);
          gl.bindTexture(gl.TEXTURE_2D, mist[k].t);
          gl.uniform2f(blur.u('way'), 1 - k, k);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        }
        gl.enable(gl.BLEND);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, canvas.width, canvas.height);
        if (!i) all(D);
        gl.useProgram(glass.p);
        gl.bindVertexArray(empty);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, mist[0].t);
        gl.uniform1i(glass.u('from'), 0);
        gl.uniform4f(glass.u('tint'), tint[0], tint[1], tint[2], tint[3]);
        gl.uniform2f(glass.u('view'), W, H);
        gl.uniform4f(glass.u('at'), p.x + p.w / 2, p.y + p.h / 2, p.w, p.h);
        gl.uniform1f(glass.u('px'), D);
        gl.uniform1f(glass.u('round_'), p.round);
        gl.uniform1f(glass.u('share'), p.a);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      if (!seen.length) {
        gl.viewport(0, 0, canvas.width, canvas.height);
        all(D);
      }
      gl.bindVertexArray(null);
    },
  };
}
