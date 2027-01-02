// GLSL of the creation: the page moves back and the material spreads over it.
import type { Style } from '../engine/types';

/** Milliseconds from the start of the creation: when a part begins and how long it takes. */
export const TIMES = {
  go: [0, 640],
  late: 100,
  take: [540, 480],
  develop: [660, 1000],
  turn: [480, 480],
  /** The card is pulled together, comes up to the eye and drops on the desk. */
  gather: 580,
  top: 800,
  hit: 900,
  wave: 520,
  settle: [900, 980],
  end: 1250,
};

/** The same for a new design over the old one: the material only, and quicker. */
export const RECAST = { take: [0, 480], develop: [40, 640], turn: [0, 420], end: 700 };

/** How a material arrives; the number is the shader's `uWay`. The rest flow in one front or go by a grid. */
export const WAYS: Partial<Record<Style, number>> = {
  water: 1,
  receipt: 2,
  glass: 3,
  screen: 4,
  insert: 5,
  board: 6,
  graffiti: 7,
};

export const GLSL = /* glsl */ `#version 300 es
precision highp float;
uniform vec2 uC0, uGrid, uWH; uniform float uTake, uCU, uGo, uRows, uDev, uWide; uniform highp int uWay; uniform vec4 uWin; uniform vec3 uBrick;
float h1(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h1(i), h1(i+vec2(1,0)), f.x), mix(h1(i+vec2(0,1)), h1(i+vec2(1,1)), f.x), f.y); }
float box(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
// How far the material still has to go at this point: below zero it has arrived.
// The ways of the materials: 0 one front or a grid, 1 a watercolour, 2 a receipt, 3 glass bricks, 4 a screen, 5 a sheet that turns over, 6 a circuit board, 7 a spray can.
float fed(){ float n = uTake * 9.; return min(1., (floor(n) + smoothstep(0., .7, fract(n))) / 9.); } // a printer feeds paper in short pulls
vec2 brick(vec2 q){ float r = floor((q.y / 1.174 + .5) * uBrick.y); return vec2(floor((q.x / .974 + .5) * uBrick.x + mod(r, 2.) * uBrick.z), r); }
// Stitches and tiles arrive one by one, an engraving is cut row by row, the rest flows in one front.
float ahead(vec2 q){
  if (uTake <= 0.) return 1.;
  if (uWay == 1) return max(-box(q - uWin.xy, uWin.zw * .5, .01), 0.) * .9 + max(.12 - max(box(q, vec2(.5, .6), .045) + .12, 0.), 0.) - (uTake * 1.1 - .04); // from the rim of the paper inwards
  if (uWay == 2) return q.y + .63 - fed() * 1.27;
  if (uWay == 3) { vec2 b = brick(q); return (b.y + clamp(b.x / uBrick.x, 0., 1.) * .8 + h1(b) * .25) / uBrick.y - (uTake * 1.16 - .05); }
  if (uWay == 4) return (.62 - q.y) / 1.24 - (uTake * 1.1 - .05);
  if (uWay == 6) { // copper runs out from the main picture along straight tracks, every track at its own pace
    vec2 d = q - uC0, a = abs(d); bool wide = a.x > a.y; float track = floor((wide ? q.y : q.x) * 34.), far = max(max(a.x, a.y), (a.x + a.y) * .74);
    return far - uTake * 1.62 + .06 + h1(vec2(track, wide ? 1. : 2.) + step(0., wide ? d.x : d.y) * 7.) * .42 * smoothstep(.0, .25, far); }
  if (uWay == 7) { // an arm with a can: wide passes from side to side, grain at the rim of the spray
    float y = (.64 - q.y) / 1.28 * 4. + (vn(q * 7.) - .5) * .30, r = clamp(floor(y), 0., 3.), x = mod(r, 2.) < .5 ? q.x + .5 : .5 - q.x, in_ = abs(y - r - .5);
    return (r + x * .9 + in_ * in_ * .9) / 4. + (h1(floor(q * 260.)) - .5) * .09 - (uTake * 1.32 - .10); }
  if (uRows > 0.) { float r = floor((.62 - q.y) * uRows), x = mod(r, 2.) < .5 ? q.x + .5 : .5 - q.x; return (r / uRows / 1.24) * .82 + x * .16 + h1(vec2(r, 3.)) * .05 - (uTake * 1.16 - .06); }
  vec2 at = floor((q + vec2(.5, .6)) * uGrid), s = uGrid.x > 0. ? (at + .5) / uGrid - vec2(.5, .6) : q; // whole tiles, counted from the corner as in the material
  float d = length(s - uC0) + (uGrid.x > 0. ? h1(at) * .10 : (vn(q * 6.) - .5) * .12); return d - (uTake * 1.42 - .08);
}
`;
// Every sheet is a strip of four corners, placed by hand: turn and scale, shift, then the camera.
export const CORNER = `const vec2 K[4] = vec2[4](vec2(0., 0.), vec2(1., 0.), vec2(0., 1.), vec2(1., 1.)); uniform mat3 uTurn; uniform vec3 uShift; uniform vec2 uLens;
vec4 seen(vec3 p){ p = uTurn * p + uShift; return vec4(p.xy * uLens, -1.0066889 * p.z - .601, -p.z); }`;
export const PROGRAMS = {
  back: [
    `uniform vec2 uUnused; out vec2 vP; void main(){ vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.; vP = c * uWH * .5; gl_Position = vec4(c, 0., 1.); }`,
    `in vec2 vP; uniform vec3 uDesk; uniform vec3 uGlow; uniform vec2 uHit; uniform float uClear; uniform vec4 uSh, uSo; out vec4 o;
    void main(){ vec2 s = vP - uSh.xy; s = vec2(s.x * cos(uSo.w) + s.y * sin(uSo.w), s.y * cos(uSo.w) - s.x * sin(uSo.w)); float l = length((vP - vec2(uSo.z, 1.2)) * vec2(.75, 1.)); vec3 c = uDesk * mix(1.28, .62, smoothstep(0., 9.5, l)); c += (h1(gl_FragCoord.xy) - .5) / 160.; if (uClear > 0.) c = vec3(1.);
      float d = box(s, uSh.zw, .3); if (d < uSo.x) c *= 1. - uSo.y * (.62 * smoothstep(uSo.x, -uSo.x * .8, d) + .38 * smoothstep(uSo.x * .28, -uSo.x * .2, d));
      if (uHit.y > 0.) { float r = d - uHit.x * 4.6; r /= r > 0. ? .22 + uHit.x * .3 : .7 + uHit.x * 1.3; c += (uGlow * .8 + .2) * uHit.y * (exp(-r * r) * .15 + exp(-max(d, 0.) * .9) * .12 * (1. - uHit.x)); } // the blow of the landing runs over the desk
      o = uClear > 0. ? vec4(0., 0., 0., 1. - c.r) : vec4(c, 1.); } // without a desk only the shadow is left`,
  ],
  ground: [
    `out vec2 vUv, vQ, vS; void main(){ vUv = K[gl_VertexID]; vS = mix(uWH, vec2(uWide, 1.2) * uCU, uGo); vQ = (vUv - .5) * vS; gl_Position = seen(vec3(vQ, 0.)); }`,
    `uniform sampler2D uBare, uPhoto; uniform float uFade; in vec2 vUv, vQ, vS; out vec4 o;
    void main(){ float r = .045 * uCU * smoothstep(.0, .5, uGo), d = box(vQ, vS * .5, r), a = fwidth(d); float al = uGo > 0. ? smoothstep(a, -a, d) : 1.; al *= smoothstep(-.02, .02, ahead(vQ / uCU)); if (al < .004) discard; o = vec4(mix(texture(uPhoto, vUv).rgb, texture(uBare, vUv).rgb, smoothstep(0., .04, uGo)) * al, al) * uFade; }`,
  ],
  tiles: [
    `in vec4 aFrom, aTo, aUv, aCut; in vec3 aMore; uniform float uMs; out vec2 vUv, vQ, vP, vS; flat out float vK; out float vT;
    float ease(float p){ return p < .5 ? 8. * p*p*p*p : 1. - pow(-2. * p + 2., 4.) / 2.; }
    void main(){ float t = ease(clamp((uMs - ${TIMES.go[0]}. - aMore.x * ${TIMES.late}.) / ${TIMES.go[1]}., 0., 1.)); vec4 r = mix(aFrom, aTo, t), u = mix(aUv, aCut, t); vec2 k = K[gl_VertexID]; vS = r.zw; vP = (k - .5) * r.zw; vQ = r.xy + vP; vT = t; vK = aMore.z; vUv = mix(u.xy, u.zw, k); gl_Position = seen(vec3(vQ, sin(3.14159 * t) * aMore.y)); }`,
    `uniform sampler2D uPhoto, uClean; uniform float uFade; in vec2 vUv, vQ, vP, vS; flat in float vK; in float vT; out vec4 o;
    void main(){ float r = min(min(vS.x, vS.y) * .5, .02 * uCU) * vT * step(vK, .5), d = box(vP, vS * .5, r), a = fwidth(d); float al = (vT > 0. ? smoothstep(a * .5, -a * .5, d) : 1.) * smoothstep(-.02, .02, ahead(vQ / uCU));
      if (uGo > 0.) { float e = box(vQ, mix(uWH, vec2(uWide, 1.2) * uCU, uGo) * .5, .045 * uCU * smoothstep(.0, .5, uGo)), b = fwidth(e); al *= smoothstep(b, -b, e); } vec3 g = texture(uPhoto, vUv).rgb, c = mix(g, texture(uClean, vUv).rgb, smoothstep(0., .04, uGo));
      if (vK > .5) { al *= mix(1., smoothstep(.04, .22, distance(c, g)), smoothstep(0., .04, uGo)); c = g; } // letters travel without the paper under them
      if (al < .004) discard; o = vec4(c * al, al) * uFade; }`,
  ],
  card: [
    `out vec2 vUv, vQ; void main(){ vUv = K[gl_VertexID]; vQ = (vUv - .5) * vec2(1.26, 1.5); gl_Position = seen(vec3(vQ * uCU, 0.)); }`,
    `uniform sampler2D uFace; uniform float uFade, uOut; uniform vec3 uGlow, uPaper; uniform float uRidge[5]; uniform highp int uFar; in vec2 vUv, vQ; out vec4 o;
    // Paint on wet paper: every ridge starts from its own drop, the far ones first. A pale wash runs ahead, the pigment settles behind it, darker at the rim.
    float fbm(vec2 p){ return vn(p) * .55 + vn(p * 2.3 + 7.) * .28 + vn(p * 5.1 + 3.) * .17; }
    vec3 film(vec3 c){ if (uWay != 1 || uDev >= 1.) return c; float in_ = smoothstep(.0, -.05, box(vQ - uWin.xy, uWin.zw * .5 + .03, .03)), n = float(uFar), d = 0., x = 0.;
      for (int i = 0; i < uFar; i++) { float past = smoothstep(.05, -.05, vQ.y - uRidge[i] + (vn(vec2(vQ.x * 5., float(i) * 3.)) - .5) * .08); d += past; x = mix(x, h1(vec2(float(i), 5.)) * .7 - .35, past); }
      float when = d / n * .62 + abs(vQ.x - x) * .20 + (fbm(vQ * 5.) - .5) * .34 + .10, t = uDev * 1.30 - when, wash = smoothstep(0., .035, t), full = smoothstep(.04, .34, t), rim = exp(-pow((t - .03) / .022, 2.)) * (1. - smoothstep(.85, 1., uDev));
      vec3 bare = uPaper * (.975 + .05 * vn(vQ * 90.) + .03 * vn(vQ * 210.)), wet = mix(bare, c, .38 + .62 * full); wet *= mix(vec3(1.), .55 + .45 * wet, rim); return mix(c, mix(bare, wet, wash), in_); }
    void shade(){
      if (uOut > 0.) { vec4 c = texture(uFace, vUv) * smoothstep(-.02, .02, ahead(vQ)) * (1. - smoothstep(.9, 1., uTake)); o = c; return; } // the old card stays where the new material has not arrived
      if (uTake > .999) { vec4 c = texture(uFace, vUv); if (c.a < .004) discard; o = vec4(film(c.rgb), c.a); return; }
      float f = ahead(vQ), k = smoothstep(.02, -.02, f), wave = exp(-pow(f / (uRows > 0. ? .03 : uWay == 4 ? .05 : .075), 2.)) * step(.001, uTake), in_ = smoothstep(.004, -.004, box(vQ, vec2(.5, .6), .045)), flash = uWay == 1 || uWay == 2 || uWay == 7 ? 0. : 1.; vec2 at = vUv;
      if (uWay == 2) { at.y += (1. - fed()) * 1.27 / 1.5; if (at.y > 1. || (uTake < .97 && vQ.y < -.594)) discard; k = 1.; } // the paper itself moves up and out of the card's lower edge, its top comes out first
      else if (uWay == 3) at.y -= smoothstep(-.10, .02, f) * .035; // a brick settles into its place from above
      else if (uWay == 0 && uRows == 0.) at -= normalize(vQ - uC0 + 1e-4) * wave * .02 * smoothstep(0., -.07, box(vQ, vec2(.5, .6), .045));
      vec4 c = texture(uFace, at);
      float soft = uGrid.x > 0. || uWay == 3 ? .4 : 1.; c.rgb = film(c.rgb); float glass = smoothstep(.01, -.01, box(vQ - uWin.xy, uWin.zw * .5, .03)); if (uWay == 4) { c.rgb *= 1. + 1.6 * glass * exp(min(f, 0.) * 7.); soft = mix(.25, 1., glass); } // fresh phosphor is brighter
      o = vec4(c.rgb * k + flash * in_ * soft * (uGlow * wave * .34 + exp(-pow(f / .018, 2.)) * step(.001, uTake) * .18), c.a * k); }
    void main(){ shade(); o *= uFade; }`,
  ],
  // The finished card while it is pressed; the numbers are those of `FEEL` in press.ts. Where nothing happens it gives the very pixels of `card`.
  press: [
    `out vec2 vUv, vQ; void main(){ vUv = K[gl_VertexID]; vQ = (vUv - .5) * vec2(1.26, 1.5); gl_Position = seen(vec3(vQ * uCU, 0.)); }`,
    `uniform sampler2D uFace; uniform float uFade, uLast; uniform vec3 uGlow; uniform vec3 uTile; uniform vec4 uTap[3]; uniform highp int uSkin; in vec2 vUv, vQ; out vec4 o;
    vec2 off = vec2(0.), split = vec2(0.); vec3 mul = vec3(1.), add = vec3(0.); vec4 paint = vec4(0.); float damp_ = 0.; // where to look instead, colours apart, darker, light, paint over it, water in the paper
    float ring(float r, float at, float w){ r = (r - at) / w; return exp(-r * r); }
    vec3 hue(float t){ return .5 + .5 * cos(6.2832 * (t + vec3(0., .33, .67))); }
    // A hollow: what is in it looks smaller, the wall that turns from the window above is darker. Below zero it is a bulge.
    void dent(vec2 d, float p, float w, float deep, float dark){ float r = length(d), g = exp(-r * r / (w * w)); off += d * p * deep * g; mul *= 1. - dark * p * g * dot(d, vec2(-.47, .88)) / w * 1.6; }
    // A block that was struck some time ago: it jumps and dies away.
    float struck(float s){ return s > 0. ? smoothstep(0., .04, s) * exp(-s * 7.) : 0.; }
    // The tile at this point: its middle, and in z the distance to its edge. The same cut as piece() in the engine's shaders. uTile: pattern, tiles in a row, half width of the one with the name.
    vec3 piece(vec2 p){
      const vec2 F = vec2(.499, .599); float S = 2. * F.x / uTile.y, d; vec2 q = p + F, ce;
      if (uTile.x < .5 || uTile.x > 3.5) { vec2 s = vec2(S, 2. * F.y / floor(2. * F.y / S + .5)); ce = (floor(q / s) + .5) * s - F; vec2 g = s * .5 - abs(p - ce); d = min(g.x, g.y); }
      else if (uTile.x < 1.5) { vec2 s = vec2(S * .5, 2. * F.y / floor(F.y / S + .5)); float c = floor(q.x / s.x), o = mod(c, 2.) * .5; ce = (vec2(c, floor(q.y / s.y + o) - o) + .5) * s - F; vec2 g = s * .5 - abs(p - ce); d = min(g.x, g.y); }
      else if (uTile.x < 2.5) { vec2 r = vec2(S, S * 1.7320508), h = r * .5, a = mod(p, r) - h, b = mod(p - h, r) - h, g = dot(a, a) < dot(b, b) ? a : b; ce = p - g; g = abs(g); d = S * .5 - max(dot(g, vec2(.5, .8660254)), g.x); }
      else { float R = S * .5, top = ceil((p.y + R) / R); d = 9.; ce = p; for (int k = 0; k < 4; k++) { float row = top - float(k), o = mod(row, 2.) * .5; vec2 c = vec2((floor(p.x / S - o + .5) + o) * S, row * R); float r = length(p - c); if (r < R) { d = min(d, R - r); ce = c - vec2(0., R * .5); break; } d = min(d, r - R); } }
      float name = box(p - vec2(0., -.4625), vec2(uTile.z, .076), .002); return name < 0. ? vec3(0., -.4625, -name) : vec3(ce, min(d, name));
    }
    float bright(){ vec4 c = texture(uFace, vUv); return max(max(c.r, c.g), c.b); }
    void answer(vec4 tap){
      vec2 q = vQ, d = q - tap.xy; float r = length(d), p = tap.z, a = tap.w, e = 1. - smoothstep(.55, 1., a / uLast); vec2 n = d / max(r, .001);
      if (uSkin < 0) add += (uGlow * .6 + .4) * p * .16 * exp(-r * r / .03);
      else if (uSkin == 0) { // paper: the cut lines tremble, one row after another
        float row = (floor(q.y * 51.6) + .5) / 51.6 - tap.y, w = ring(abs(row), a * 1.3, .1) * e; dent(d, p, .15, .2, .2);
        off.x += sin(abs(row) * 75. - a * 60.) * w * .008 * exp(-abs(d.x) * 2.); }
      else if (uSkin == 1) { // layers of nacre: the colours run outwards, hardly seen on the lacquer
        float s = r + (vn(q * 5.) - .5) * .09; vec3 c = hue(s * 3.2 - a * 1.4) - .32; dent(d, p, .13, .08, .1);
        add += c * (ring(s, a * .72, .15) * .62 * e + p * .36 * exp(-r * r / .016)) * (.1 + .9 * smoothstep(.25, .6, bright())); }
      else if (uSkin == 2) { // one tile goes down, the ones around it knock
        vec3 t = piece(q); vec2 m = t.xy, l = q - m; float far = length(m - tap.xy), rim = smoothstep(.016, .002, t.z); bool own = distance(m, piece(tap.xy).xy) < .004;
        float k = own ? p : struck(a - far * .55) * exp(-far * 2.6) * .9, side = dot(l, vec2(-.47, .88)) / (length(l) + .004); off += l * k * .10; mul *= 1. - k * (own ? .13 : .06) - .5 * max(k, 0.) * rim * max(side, 0.); add += .5 * max(k, 0.) * rim * max(-side, 0.);
        add += (own ? .5 : .28) * ring((l.x + l.y) * uTile.y, (a - .1 - far * .55) * 7. - 1.2, .16) * e * exp(-far * 2.) * (1. - rim); }
      else if (uSkin == 3) { // thread is soft: a deep hollow, and every stitch leans its own way
        vec2 i = floor((q + vec2(.46, .56)) / .023); float s = h1(i) - .5, w = p * exp(-r * r / .03) + ring(r, a * .62, .07) * .35 * e; dent(d, p, .19, .26, .5);
        off += vec2(s, h1(i + 9.) - .5) * .012 * w; mul *= 1. + s * .5 * w; }
      else if (uSkin == 4) { // metal hums, a glint runs over the glaze
        float u = abs(dot(d, vec2(.82, .57))), at = a * 2.; add += vec3(1., .98, .94) * (ring(u, at, .04) * .4 + ring(u, at - .11, .014) * .22) * e * smoothstep(0., .06, a);
        off += n * sin(r * 80. - a * 75.) * exp(-a * 5. - r * 3.) * .003; dent(d, p, .09, .05, .08); }
      else if (uSkin == 5) { // foil: a rainbow opens around the finger
        vec3 c = hue(atan(d.y, d.x) / 3.1416 + r * 3.5 - a * 1.3); dent(d, p, .12, .16, .45); add += c * (ring(r, a * .9, .1) * .42 * e + p * .26 * exp(-r * r / .01)); }
      else if (uSkin == 6) { // wet paint: ripples, then a damp spot that dries from the rim
        float s = r + (vn(mat2(.8, .6, -.6, .8) * q * 5.) - .5) * .08 + (vn(mat2(.5, .87, -.87, .5) * q * 13. + 4.) - .5) * .045 + (vn(q * 34.) - .5) * .018, edge = .04 + .17 * (1. - exp(-a * 2.6)), dry = smoothstep(0., .1, a) * (1. - smoothstep(.3, 1., a / uLast));
        off += n * sin((r - a * .45) * 60.) * ring(r, a * .45 - .05, .11) * .012 * exp(-a * 1.3); damp_ = max(damp_, dry * (.62 * smoothstep(edge + .02, edge - .05, s) + .34 * ring(s, edge, .011))); dent(d, p, .12, .08, .12); }
      else if (uSkin == 7) { // thermal paper keeps the warmth of the finger for a while, its ridges too
        vec2 f = mat2(.97, .24, -.24, .97) * d * vec2(1.25, .92); float l = length(f - vec2(.004, -.012)) + (vn(f * 38.) - .5) * .012, warm = smoothstep(0., .14, a) * (1. - smoothstep(.3, 1., a / uLast));
        float print = smoothstep(.066, .040, length(f) + (vn(q * 60.) - .5) * .02) * (.34 + .66 * smoothstep(-.35, .45, sin(l * 620.))) * (.7 + .3 * h1(floor(q * 220.))); paint = vec4(.16, .15, .22, max(paint.a, print * warm * .62));
        float y = abs(d.y), w = ring(y, a * 1.1, .12) * e; off.y += sin((y - a * 1.1) * 24.) * w * .010; mul *= 1. + cos((y - a * 1.1) * 24.) * w * .05; dent(d, p, .16, .12, .14); }
      else if (uSkin == 8) { // the block under the finger lights up, and the light goes from block to block
        vec2 i = brick(q), m = vec2((i.x + .5 - mod(i.y, 2.) * uBrick.z) / uBrick.x - .5, (i.y + .5) / uBrick.y - .5) * vec2(.974, 1.174), l = (q - m) * uBrick.xy; float far = length(m - tap.xy);
        float k = (i == brick(tap.xy) ? max(p, 0.) * .8 : 0.) + struck(a - far * .6) * exp(-far * 3.) * 1.2, heart = 1. - smoothstep(.1, .62, length(l)); off += (q - m) * k * .16; mul *= mix(vec3(1.), uGlow * 1.3 + .05, min(k, 1.) * .55 * (1. - heart * .8)); add += (uGlow * .5 + .5) * k * .9 * heart; }
      else if (uSkin == 9) { // the beam of the tube goes astray, only behind the glass
        float in_ = smoothstep(.0, -.03, box(q - uWin.xy, uWin.zw * .5, .03)), w = ring(r, a * 1.0, .08) * e, line = floor(q.y * 110.), t = ring(abs(d.y), a * 1.1, .05) * e;
        split += n * (p * .012 * exp(-r * r / .03) + w * .010) * in_; off.x += (h1(vec2(line, floor(a * 24.))) - .5) * .034 * t * in_; off += d * p * .16 * exp(-r * r / .02) * in_; mul *= 1. + (w * .5 + p * .35 * exp(-r * r / .02)) * in_; }
      else if (uSkin == 10) { // gum: a bubble under the finger, and the whole sheet wobbles after it
        dent(d, -p, .16, .40, .34); vec2 s = d - vec2(-.045, .060); add += max(p, 0.) * (.5 * exp(-dot(s, s) / .0005) + .10 * exp(-dot(s, s) / .006)); off += n * sin(r * 24. - a * 24.) * exp(-a * 3.6 - r * 1.6) * smoothstep(0., .08, r) * .011; }
      else if (uSkin == 11) { // a signal runs out along the tracks
        vec2 b = abs(d), g = vec2(.009, 0.); float far = max(max(b.x, b.y), (b.x + b.y) * .74), at = a * 1.15 - .02; vec3 c = texture(uFace, vUv).rgb, flat_ = (texture(uFace, vUv + g).rgb + texture(uFace, vUv - g).rgb + texture(uFace, vUv + g.yx).rgb + texture(uFace, vUv - g.yx).rgb) * .25;
        float metal = smoothstep(.02, .12, dot(c - flat_, vec3(.6))); // what is thin and brighter than the board: copper, pins, print
        add += (uGlow * .7 + .3) * metal * e * (ring(far, at, .035) + step(far, at) * exp((far - at) * 7.) * .55); add += (uGlow * .7 + .3) * max(p, 0.) * (ring(r, .045, .010) * .5 + .16 * exp(-r * r / .002)); }
      else if (uSkin == 12) { // a burst from the can: mist, grain at its rim, one run
        float w = .06 + .10 * (1. - exp(-a * 9.)), g = h1(floor(q * 430.)), gone = 1. - smoothstep(.4, 1., a / uLast), x = tap.x + (h1(tap.xy) - .5) * .03, len = .20 * (1. - exp(-max(a - .12, 0.) * 3.2));
        float mist = smoothstep(g * .7, g * .7 + .5, 1.2 * exp(-r * r / (w * w))), y = tap.y - q.y, run = smoothstep(.0065, .0045, length(vec2(q.x - x - (vn(vec2(q.y * 14., 3.)) - .5) * .006, y - clamp(y, 0., len)))); vec3 wall = texture(uFace, tap.xy / vec2(1.26, 1.5) + .5).rgb; paint = vec4(distance(wall, uGlow) < .5 ? uGlow * .3 : uGlow, max(paint.a, max(mist * .85, run * step(.001, len)) * gone)); }
      else { // the tube loses contact for a moment, twice, and comes back brighter
        float s = a - r * .09, lit = smoothstep(.2, .6, bright()), k = 1. - .62 * ring(s, .07, .028) - .38 * ring(s, .20, .035) + .30 * ring(s, .36, .09); mul *= mix(1., k - .10 * p * exp(-r * r / .03), .35 + .65 * lit); }
    }
    void main(){
      for (int i = 0; i < 3; i++) if (uTap[i].w >= 0.) answer(uTap[i]);
      // Near the outline nothing is moved, or the edge of the card would fray.
      float in_ = smoothstep(0., -.06, box(vQ, vec2(.5 * uWide, .6), .045)); vec2 k = in_ / vec2(1.26, 1.5), at = vUv + off * k; vec4 c = texture(uFace, at);
      if (split != vec2(0.)) c.rb = vec2(texture(uFace, at + split * k).r, texture(uFace, at - split * k).b);
      c.rgb = mix(c.rgb, paint.rgb * c.a, paint.a); c.rgb *= mix(vec3(1.), c.rgb * .9 + .04, damp_) * mul; // light adds less where it is light already
      o = vec4(clamp(c.rgb + add * (c.a - c.rgb * .7), 0., c.a), c.a) * uFade; }`,
  ],
};
