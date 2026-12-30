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
};
