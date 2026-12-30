// Fourteen cards, one light. A material is two shaders:
//   bake  runs once for a card and a size: relief, pattern, colours, lettering and shadow go into small textures (g-buffer);
//   light runs whenever the card is tilted: reads those textures and works out nothing but the light.
// `keep` lists what the bake writes: n = 2 half floats, N = 4 half floats, c = colour 10 bits and a 2 bit sort, w = 4 bytes, v = 2 bytes.

import type { Style } from './types';

/** What every bake begins with; the backs in backs.ts are written in the same words. */
export const bake = `#version 300 es
precision highp float;
in vec2 uv;
uniform vec2 C0; uniform float kind, seed, isDark;
uniform vec3 cPaper, cInk, cA, cB, cC;
uniform vec4 V0, V1; // details of the material, see each shader
#define PI 3.14159265
float h1(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h1(i), h1(i+vec2(1,0)), f.x), mix(h1(i+vec2(0,1)), h1(i+vec2(1,1)), f.x), f.y); }
uniform int N; uniform vec4 R[48]; uniform vec4 M[48];
uniform sampler2D field, grid, label;
float box(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
// Outline of the object. The edge is a setting: 0 perforated, 1 smooth (the fraction makes it rounder), 2 rough, 3 figured corners,
// 4 a pool held by surface tension, 5 a broken slab, 6 a circuit board with holes for screws, 7 the fine teeth of a real postage stamp, 8 a narrow strip torn off a roll, 9 the soft edge of handmade paper, 10 a thin sheet cut to 85 by 62.
uniform float edge;
float zig(float t, float s){ float i = floor(t); return mix(h1(vec2(i, s)), h1(vec2(i + 1., s)), fract(t)); }
float stamp(vec2 p){
  vec2 b = vec2(.5, .6), q = abs(p);
  if (edge > 9.5) return box(p, vec2(.438, .6), .003);
  if (edge > 8.5) return box(p, b - .008, .012) + (vn(p * 17. + seed) - .5) * .013 + (vn(p * 52. + seed) - .5) * .008 + (vn(p * 140.) - .5) * .004;
  // Straight sides, as the roll is cut in the factory; small teeth of the cutter above and below. One cut parts two receipts, so the teeth of one end are the gaps of the other. A hand never tears quite level.
  if (edge > 7.5) { float up = step(0., p.y), t = p.x / .0142 + up * .5, z = abs(fract(t) - .5) * 2., level = (vn(vec2(p.x * 2.6 + 4., up * 7. + seed)) - .5) * .011 + p.x * (h1(vec2(seed, up)) - .5) * .010; return max(q.x - .40, (q.y - b.y + .007 + level + z * .0078 * (.75 + .5 * h1(vec2(floor(t), up)))) * .7); }
  if (edge > 6.5) { float s = 1. / 14., d = box(p, b, .002), c = min(length(q - vec2(b.x, floor(q.y / .075 + .5) * .075)), length(q - vec2(floor(q.x / s + .5) * s, b.y))); return max(d, .0215 - c); }
  if (edge < .5) { float d = box(p, b, .004), c = min(length(q - vec2(b.x, (floor(q.y / .1) + .5) * .1)), length(q - vec2((floor(q.x / .1) + .5) * .1, b.y))); return max(d, .031 - c); }
  if (edge < 1.95) return box(p, b, .045 + .2 * (edge - 1.));
  if (edge < 2.5) return box(p, b - .018, .035) + (vn(p * 8. + seed) - .5) * .036 + (vn(p * 27. + seed) - .5) * .014 + (vn(p * 80.) - .5) * .004;
  if (edge < 3.5) return max(box(p, b, .004), .062 - length(q - b));
  if (edge < 4.5) return box(p, b - .014, .13) + (vn(p * 3.6 + seed) - .5) * .058;
  if (edge > 5.5) return max(box(p, b, .03), .0165 - length(q - vec2(.452, .552)));
  if (edge < 5.5) { float sx = sign(p.x) + seed, sy = sign(p.y) + seed + 7.; vec2 off = vec2(zig(p.y * 11., sx) * .036 + zig(p.y * 31., sx + 3.) * .012, zig(p.x * 11., sy) * .036 + zig(p.x * 31., sy + 3.) * .012); float d = max(q.x - b.x + off.x, q.y - b.y + off.y); return max(d, dot(q, vec2(.68, .73)) - .735 + .05 * h1(vec2(sx, sy))); }
  return 0.;
}
vec3 col(float i){ return i < .5 ? cPaper : i < 1.5 ? cInk : i < 2.5 ? cA : i < 3.5 ? cB : cC; }
vec3 enc(vec3 c){ return sqrt(clamp(c * .5, 0., 1.)); }
// Depth: the lowest and the highest point of the relief, the thickness of the body, how much wider the body gets downwards. The front is the plane 0.
uniform vec4 DP;
// The last two channels of every material: the distance to the outline and the height of this point.
float rim_(float sd){ return clamp(.5 - sd * 12., 0., 1.); }
float lay(float h){ return clamp((h - DP.x) / (DP.y - DP.x), 0., 1.); }
`;
const light = `#version 300 es
precision highp float;
in vec2 uv;
uniform vec2 C0; uniform float kind, seed, isDark;
uniform vec3 cPaper, cInk, cA, cB, cC;
uniform vec4 V0, V1; // details of the material, see each shader
#define PI 3.14159265
float h1(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h1(i), h1(i+vec2(1,0)), f.x), mix(h1(i+vec2(0,1)), h1(i+vec2(1,1)), f.x), f.y); }
uniform vec2 T; uniform float cast_; uniform highp sampler2D g0, g1, g2, g3; out vec4 frag;
// Depth. The eye looks at the card from E, the front of the card is the plane 0. The ray of a pixel moves by S for every unit it goes down.
// It meets the front, something raised or sunk, the side of the card, the inside of a hole, or nothing at all.
uniform vec3 E; uniform vec4 DP; uniform float edge;
vec2 SH(vec2 t); // distance to the outline and height, from the texture of the material
float bend(vec2 p); // how a sheet curls: its height at this point
vec3 wall(vec2 p, float z, vec2 n); // colour of the side, z below the front; n points outwards
vec2 P, S; float Z, aa, top_, side_, face_; vec3 sideC; // the point that was hit, its height, how much front and side there is, 1 on the side of a raised part
vec2 tc(vec2 q){ return q / vec2(1.26, 1.5) + .5; }
float sdAt(vec2 q){ return (.5 - SH(tc(q)).x) / 12.; }
float high(vec2 q){ return mix(DP.x, DP.y, SH(tc(q)).y); }
vec4 at(highp sampler2D s){ return textureLod(s, tc(P), 0.); }
// The same for something that lies deeper under a clear surface, and for numbers that must not be mixed.
vec4 under(highp sampler2D s, float z){ return textureLod(s, tc(P + S * z), 0.); }
vec4 exact(highp sampler2D s, float z){ return texelFetch(s, clamp(ivec2(tc(P + S * z) * vec2(textureSize(s, 0))), ivec2(0), textureSize(s, 0) - 1), 0); }
vec3 dec(vec3 c){ return c * c * 2.; }
vec3 up(vec2 n){ return vec3(n, sqrt(max(0., 1. - dot(n, n)))); }
float pane(vec2 q, vec2 c, vec2 b, float s){ vec2 d = abs(q - c) - b; return smoothstep(s, -s, d.x) * smoothstep(s, -s, d.y); }
// A photo studio: one large window above, a strip on the right, a low fill on the left.
vec3 env(vec3 d, float rough){
  vec2 q = d.xy / max(d.z, .12); float s = .03 + rough * .9;
  vec3 c = mix(vec3(.035,.04,.05), vec3(.42,.44,.47), smoothstep(-.9, 1., d.y));
  c += vec3(3.1,3.05,2.95) * pane(q, vec2(-.32,.62), vec2(.46,.2), s) / (1. + rough * 1.2);
  c += vec3(1.5,1.6,1.8) * pane(q, vec2(.95,.05), vec2(.1,.85), s) / (1. + rough);
  c += vec3(.5,.47,.42) * pane(q, vec2(-1.2,-.5), vec2(.22,.5), s * 1.5);
  return c;
}
mat3 tilt(){ float a = T.x * .5, b = T.y * .5; return mat3(cos(a),0.,-sin(a), 0.,1.,0., sin(a),0.,cos(a)) * mat3(1.,0.,0., 0.,cos(b),-sin(b), 0.,sin(b),cos(b)); }
vec3 view(vec2 p){ return normalize(vec3(-p * .42, 1.)); }
vec3 bounce(vec2 p, vec3 n){ return reflect(-view(p), normalize(tilt() * n)); }
float fres(vec2 p, vec3 n){ return pow(1. - clamp(dot(view(p), normalize(tilt() * n)), 0., 1.), 5.); }
vec3 tone(vec3 c){ c = max(c, 0.); c = (c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14); return pow(clamp(c, 0., 1.), vec3(1./2.2)); }
const vec3 SUN = vec3(-.360, .680, .640);
float lit(vec3 n){ return clamp(dot(normalize(tilt() * n), SUN), 0., 1.); }
float bx(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
// The soft shadow lies a little behind the card.
float shadow(){ if (cast_ <= 0.) return 0.; vec2 b = vec2(edge > 9.5 ? .438 : edge > 7.5 && edge < 8.5 ? .40 : .5, .6); return cast_ * .55 * smoothstep(.085, -.05, bx(uv + S * (DP.z + .03) + vec2(-.013, .036) - T * .012, b, .04)); }
bool hit(){
  aa = fwidth(uv.x); S = (uv - E.xy) / max(abs(E.z), .2); float l = length(S); S *= min(1., 1.2 / max(l, 1e-4)); l = min(l, 1.2);
  vec2 b = uv - S * bend(uv); b = uv - S * bend(b);
  float d = sdAt(b); top_ = smoothstep(aa, -aa, d); side_ = face_ = 0.; sideC = vec3(0.); P = b; Z = 0.;
  if (top_ < 1.) {
    // Outside the front: down along the ray until the side is met. Holes go straight through, the outer side may flare.
    float fl = bx(b, vec2(.48, .58), 0.) < 0. ? 0. : DP.w, z = 0.; side_ = smoothstep(aa, -aa, sdAt(b + S * DP.z) - fl * DP.z);
    if (side_ > 0.) {
      for (int i = 0; i < 7; i++) { if (d < aa * .2 || z >= DP.z) break; z = min(DP.z, z + d / (l + fl + 1e-3)); d = sdAt(b + S * z) - fl * z; }
      vec2 q = b + S * z, e = vec2(.003, 0.), n = vec2(sdAt(q + e.xy) - sdAt(q - e.xy), sdAt(q + e.yx) - sdAt(q - e.yx)); sideC = wall(q, z, n / (length(n) + 1e-5));
    }
  }
  if (top_ <= 0.) { frag = vec4(tone(sideC) * side_, side_ + shadow() * (1. - side_)); return false; }
  float span = DP.y - DP.x;
  if (span > .0015) {
    // Relief: from its highest plane down until the ray is under the surface.
    float n = clamp(ceil(l * span / aa * .5), 1., 10.), dz = span / n, z = DP.y, gap = z - high(b - S * z), was = gap;
    if (gap > span * .006) {
      for (float i = 0.; i < n; i++) { was = gap; z -= dz; gap = z - high(b - S * z); if (gap <= 0.) break; }
      // Halve the last step twice, then a straight line between its ends.
      if (gap <= 0.) { float lo = z, hi = z + dz; for (int i = 0; i < 2; i++) { z = (lo + hi) * .5; float g = z - high(b - S * z); if (g <= 0.) { lo = z; gap = g; } else { hi = z; was = g; } } z = mix(lo, hi, clamp(-gap / max(was - gap, 1e-5), 0., 1.)); }
    }
    P = b - S * z; Z = z; face_ = smoothstep(.12, .5, (high(P + S / (l + 1e-4) * aa) - z) / span) * smoothstep(.02, .10, l);
  }
  return true;
}
// Raised parts stand in the light of the lower ones. The shadow turns with the card.
float shade(){
  if (DP.y - Z < (DP.y - DP.x) * .08) return 1.;
  vec3 L = SUN * tilt(); vec2 d = L.xy / max(L.z, .3); float s = 0., top = (DP.y - Z) / 16.;
  for (float i = 1.; i < 5.; i++) { float t = top * i * i; s = max(s, (high(P + d * t) - Z - t) / (t * .5 + .004)); } return 1. - .62 * smoothstep(0., .8, s);
}
void done(vec3 c){
  if (face_ > 0.) c *= 1. - face_ * (.55 - .40 * dot(-normalize(S + 1e-5), normalize((SUN * tilt()).xy)));
  if (top_ >= 1.) { frag = vec4(tone(c), 1.); return; }
  float a = top_ + (1. - top_) * side_; frag = vec4(tone(c) * top_ + tone(sideC) * side_ * (1. - top_), a + shadow() * (1. - a));
}
`;
/** The picture of an engraving: where it lies on the card and how dark the page is at a point of it. */
export const plate = `
vec2 half_(){ return V0.x < .5 ? vec2(.425, .405) : V0.x < 1.5 ? vec2(.6, .37) : V0.x < 2.5 ? vec2(.415, .455) : vec2(.6, .7); }
vec2 mid_(){ return V0.x < .5 ? vec2(0., .120) : V0.x < 1.5 ? vec2(0., -.33) : V0.x < 2.5 ? vec2(0., .0) : vec2(0.); }
// From the card to the page and back: the whole page always fits the picture window.
vec2 span_(){ return min(half_(), vec2(.5, V0.x > 2.5 ? .6 : V0.x > .5 && V0.x < 1.5 ? .30 : .6)) * 1.04; }
vec2 core_(){ return V0.x > .5 && V0.x < 1.5 ? vec2(0., -.285) : mid_(); }
vec2 page(vec2 p){ vec2 u = (p - core_()) / (2. * span_()); return vec2(u.x + .5, .5 - u.y); }
float tone_(vec2 p){
  vec2 u = page(p), P = vec2(-.42 + .84 * u.x, .515 - .93 * u.y); float soft = texture(field, clamp(u, .0, 1.)).r, hard = .06; vec2 k = 2. * span_() / vec2(.84, .93);
  for (int i = 0; i < N; i++) { vec2 q = (P - R[i].xy) * k, b = R[i].zw * k; float m = min(b.x, b.y), t = M[i].x; float e = t == 0. ? length(q) - m * 1.05 : box(q, b, t == 3. ? m : .004); float w = .0035; float s = smoothstep(w, -w, e); if (s <= 0.) continue;
    float v = t == 0. ? .30 + .62 * smoothstep(-.9, .9, dot(q / m, vec2(.55, -.75))) - .22 * smoothstep(.55, .0, length(q / m - vec2(-.35, .4))) : t == 1. ? .95 : t == 3. ? .88 : .34 + .34 * step(.42, fract((q.y + b.y) / .034)) * step(q.x, b.x * (h1(vec2(floor((q.y + b.y) / .034), float(i))) * .5 + .5)); hard = max(hard * (1. - s), v * s); }
  return mix(soft, clamp(hard + .14 * soft, 0., 1.), V0.w);
}
`;
export const three = `layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1; layout(location = 2) out vec4 o2;
`,
  four = `${three}layout(location = 3) out vec4 o3;
`;

const engraving = {
  deep: [0, 0.001, 0.012, 0.4],
  keep: 'ncw',
  bake:
    bake +
    `${three}${plate}float phase(vec2 p, float h){
  vec2 c = core_() + vec2((C0.x + .42) / .84 - .5, (C0.y - .515) / .93 + .5) * 2. * span_(); vec2 q = p - c;
  if (V1.x < .5) { float a = atan(q.y, q.x), r = length(q); return r / (1. + .018 * sin(a * (3. + mod(seed, 4.)) + r * 9.)) - h * .010; }
  if (V1.x < 1.5) return p.y - h * .050 * (1. - .45 * V0.w) + .011 * sin(p.x * 6. + seed) + .004 * sin(p.x * 15. + seed * 2.);
  return dot(p, vec2(.6428, .7660)) - h * .012;
}
// Ink height of the cut lines: swelling where the page is dense.
float cut_(vec2 p, float h, out float aa2){
  float ph = phase(p, h) * V0.y, fw = clamp(fwidth(ph) * 1.1, .02, .5); aa2 = fw; float f = abs(fract(ph) - .5) * 2., w = clamp((.13 + .74 * h * h * (3. - 2. * h)) * V0.z, .04, .97);
  float k = smoothstep(w + fw, w - fw, f);
  if (V1.z > .01) { vec2 q = V1.x < .5 ? vec2(dot(p, vec2(.7071)), 0.) : V1.x < 1.5 ? vec2(dot(p, vec2(.94, .34)), 0.) : vec2(dot(p, vec2(-.7660, .6428)), 0.); float g = q.x * V0.y, gw = clamp(fwidth(g) * 1.1, .02, .5), w2 = clamp((h - .52) * 1.2, 0., .6) * V1.z; k = max(k, smoothstep(w2 + gw, w2 - gw, abs(fract(g) - .5) * 2.) * step(.01, w2)); }
  return k;
}
void main(){
  vec2 p = uv; float aa = fwidth(p.x), torn = (vn(p * 130.) - .5) * .0022 + (vn(p * 50.) - .5) * .002; float sd = stamp(p) + torn, cover = smoothstep(aa, -aa, sd);
  float fib = vn(p * vec2(310., 120.)) * .5 + vn(p * vec2(110., 340.) + 9.) * .5; vec3 paper = cPaper * (isDark > .5 ? vec3(1.) : vec3(1.015, 1., .955)) * (isDark > .5 ? .86 + .34 * fib : .90 + .12 * fib);
  if (sd > aa * 3.) { o0 = o1 = vec4(0.); o2 = vec4(0., 0., rim_(sd), 0.); return; }
  vec2 e = vec2(.0016, 0.); vec2 wn = vec2(box(p - mid_(), half_(), .003), 0.); float win = wn.x + (vn(p * 120.) - .5) * .0022, inside = smoothstep(aa, -aa, win);
  float h = tone_(p), x0; float ink = cut_(p, h, x0) * inside;
  // The frame around the picture is a single firm line.
  if (V0.x < 2.5) ink = max(ink, smoothstep(.0016 + aa, .0016, abs(wn.x)) * (V0.x > .5 && V0.x < 1.5 ? step(p.y, .06) : 1.));
  vec3 tx = texture(label, vec2(p.x + .5, .5 - p.y / 1.2)).rgb;
  ink *= 1. - tx.b; vec3 picture = isDark > .5 ? cA : mix(cA, cInk, .22);
  // The second plate prints a flat tint and never lands exactly on the first.
  vec3 c = paper; if (V1.y > .5) { float t2 = tone_(p + vec2(.0035, -.0025)); float flat_ = smoothstep(.30, .36, t2) * inside * (1. - tx.b) * (.86 + .28 * (fib - .5)); vec3 tint = isDark > .5 ? mix(cB, cPaper, .35) : mix(cC, cPaper, .10); c = mix(c, tint * (.92 + .12 * fib), flat_ * .9); }
  float wear = smoothstep(.16, .30, vn(p * 240.) * .6 + vn(p * 90.) * .5); ink *= .82 + .18 * wear; float word = tx.r * (.90 + .10 * wear);
  // Intaglio: the ink stands on the paper and has a faint shine.
  vec2 gi = -vec2(dFdx(ink), dFdy(ink)) / max(aa, 1e-4) * .0011; vec2 gs = vec2(stamp(p + e.xy) - stamp(p - e.xy), stamp(p + e.yx) - stamp(p - e.yx)) / .0032;
  vec3 n = normalize(vec3(clamp(gi, -.5, .5) + (vec2(vn(p * 150.), vn(p * 150. + 7.)) - .5) * .16 + (vec2(vn(p * 3.2 + seed), vn(p * 3.2 + 20.)) - .5) * .22 + gs * smoothstep(-.008, 0., sd) * .35, 1.));
  c = mix(c, picture * .92, ink * .97); c = mix(c, isDark > .5 ? cInk * .92 : mix(cInk, cA, .12), word);
  if (V1.w > .5) { float mk = tx.g * smoothstep(.20, .42, vn(p * 38.) * .55 + vn(p * 150.) * .45 + .17); vec3 pm = isDark > .5 ? mix(cInk, cC, .3) : mix(cInk, vec3(.05), .6); c = mix(c, pm, mk * .92); }
  o0 = vec4(n.xy, 0., 0.); o1 = vec4(enc(c), 0.); o2 = vec4(max(ink, word), 0., rim_(sd), 0.);
}`,
  light:
    light +
    `vec2 SH(vec2 t){ return textureLod(g2, t, 0.).zw; }
float bend(vec2 p){ return .055 * p.x * p.x + .030 * p.y * p.y - .014; }
vec3 wall(vec2 p, float z, vec2 n){ return cPaper * (isDark > .5 ? 1.5 : .86) * (.42 + .5 * lit(vec3(n, .3))); }
void main(){
  if (!hit()) return; vec4 m = at(g2); vec2 p = P; vec3 c = dec(at(g1).rgb);
  vec3 n = up(at(g0).xy); c *= .44 + .72 * clamp(dot(normalize(tilt() * n), normalize(vec3(-.45, .85, .9))), 0., 1.); if (m.x > 0.) c += env(bounce(p, n), .35) * m.x * .035;
  done(c);
}`,
};
const foil = {
  deep: [0, 0.001, 0.022, 0.4],
  keep: 'Ncw',
  bake:
    bake +
    `${three}void main(){
  vec2 p = uv; float sd = stamp(p), aa = fwidth(p.x) * 1.1, cover = smoothstep(aa, -aa, sd);
  if (sd > aa * 3.) { o0 = vec4(0.); o1 = vec4(0.); o2 = vec4(0., 0., rim_(sd), 0.); return; }
  vec2 e = vec2(.004, 0.); float h = texture(field, p).r;
  vec2 fuv = vec2(p.x / 1. + .5, .5 - p.y / 1.2); h = texture(field, fuv).r;
  vec2 dh = vec2(texture(field, fuv + e).r - texture(field, fuv - e).r, texture(field, fuv - e.yx).r - texture(field, fuv + e.yx).r) / .008;
  float win = box(p - vec2(0., .0775), vec2(.425, .4475), .012);
  float inside = smoothstep(aa, -aa, win);
  // Grooves run around the main picture of the page.
  vec2 rel = p - C0; float r = 9., rad = .1, acc = 0.; vec2 gsum = vec2(0.); int who = 0;
  for (int i = 0; i < N; i++) { vec2 q = p - R[i].xy; float l = length(q), e2 = l - R[i].z, w = exp(-e2 * 34.); acc += w; gsum += w * q / max(l, 1e-3); if (e2 < r) { r = e2; rel = q; rad = R[i].z; who = i; } }
  float flow = -log(acc) / 34.; vec2 g = normalize(gsum + 1e-5); float d = 1.25;
  vec2 cell = floor(p * 330.); float rnd = h1(cell), rn2 = h1(cell + 7.3); float tw = (rnd - .5) * .16; g = mat2(cos(tw), -sin(tw), sin(tw), cos(tw)) * g;
  if (r < 0.) { g = normalize(rel + 1e-5); d = 2.3; } if (inside < .5) { g = vec2(0., 1.); d = 1.35; }
  vec3 n = normalize(vec3(-dh * .05 * inside, 1.)); n.xy += (vec2(vn(p * 9.), vn(p * 9. + 40.)) - .5) * .05; n.xy += (vec2(rnd, rn2) - .5) * .03;
  float bev = smoothstep(-.012, 0., sd); vec2 gs = vec2(stamp(p + e.xy) - stamp(p - e.xy), stamp(p + e.yx) - stamp(p - e.yx)); n.xy += gs / (length(gs) + 1e-4) * bev * .5;
  float wb = exp(-pow(win / .005, 2.)); n.xy += normalize(p - vec2(0., .0775)) * wb * .35 * sign(win); n = normalize(n);
  // The engraving is printed over the foil in the dark ink of the site.
  float ph = (flow + .022 * h) * V0.x + .3;
  float f = abs(fract(ph) - .5) * 2., w = mix(.14, .66, smoothstep(.02, .95, h)) * V0.y , fw = fwidth(ph) * 2.;
  fw = min(fw, .5); float ink = smoothstep(w + fw, w - fw, f) * inside, disc = r; ink *= smoothstep(-aa, aa, disc - .011); ink = max(ink, smoothstep(.0035 + aa, .0035, abs(disc)) * inside);
  float lab = texture(label, fuv).r; ink = max(ink, lab);
  // Discs carry a transparent lacquer in the colours of the site, the foil shines through.
  vec3 lac = who == 0 ? cA : who % 2 == 1 ? cB : cC; lac = lac / max(max(lac.r, max(lac.g, lac.b)), .05); vec3 mul = mix(vec3(1.), mix(vec3(1.), lac, V0.w) * 1.12, smoothstep(aa, -aa, disc + .003) * inside);
  o0 = vec4(n.xy, g); o1 = vec4(enc(mul), d < 1.3 ? 0. : d < 1.5 ? .334 : .667); o2 = vec4(ink, inside, rim_(sd), 0.);
}`,
  light:
    light +
    `vec2 SH(vec2 t){ return textureLod(g2, t, 0.).zw; }
float bend(vec2 p){ return 0.; }
vec3 wall(vec2 p, float z, vec2 n){ float k = z / DP.z; return mix(vec3(.62,.64,.68) * env(bounce(p, vec3(n * .8, .6)), .3), vec3(.80) * (.3 + .7 * lit(vec3(n, .2))), step(.28, k) * step(k, .72)); }
vec3 spectrum(float l){ // l in micrometres
  vec3 x = (vec3(l) - vec3(.615,.54,.455)) / vec3(.066,.054,.044); vec3 c = exp(-x * x); c.r += .28 * exp(-pow((l - .42) / .022, 2.)); return c;
}
vec3 grating(vec2 p, vec2 g, float d){
  vec3 V = tilt() * view(p), sum = vec3(0.);
  for (int i = 0; i < 2; i++) {
    vec3 lp = i == 0 ? vec3(-.8, 1.1, 1.3) : i == 1 ? vec3(1.2, .3, 1.) : i == 2 ? vec3(-.2,-1.3, 1.2) : vec3(.4, 1.6, .8);
    vec3 L = tilt() * normalize(lp - vec3(p, 0.)); vec2 hv = L.xy + V.xy; float u = abs(dot(hv, g)), along = dot(hv, vec2(-g.y, g.x));
    float gate = exp(-along * along * 1.6);
    for (int m = 1; m < 3; m++) sum += spectrum(d * u / float(m)) * gate / (float(m) * .55 + .45);
  }
  return sum;
}
void main(){
  if (!hit()) return;
  // A hologram has depth: the discs of lacquer and the grooves lie under the printed lines.
  vec4 m = at(g2); float dp = .034 * smoothstep(0., .03, -bx(P - vec2(0., .0775), vec2(.425, .4475), .012)); vec4 a = under(g0, dp), b = vec4(under(g1, dp * .6).rgb, exact(g1, dp).w); vec2 p = P; vec3 n = up(a.xy); float inside = m.y, d = b.w < .2 ? 1.25 : b.w < .5 ? 1.35 : 2.3;
  vec2 cell = floor(p * 330.); float rnd = h1(cell), rn2 = h1(cell + 7.3);
  vec3 rf = bounce(p, n); vec3 silver = (min(env(rf, .34), vec3(1.5)) * .72 + .34) * vec3(.62,.64,.68);
  vec3 rain = grating(p + n.xy * .6, a.zw, d); float lum = dot(rain, vec3(.333)); rain = max(vec3(0.), mix(vec3(lum), rain, .92));
  float spark = pow(rn2, 26.) * smoothstep(.25, 1.2, lum) * 3.;
  vec3 c = (silver * .62 + rain * (.52 + .1 * rnd) * V0.z * mix(.7, 1., inside) + spark) * dec(b.rgb);
  vec3 black = (isDark > .5 ? cA * .10 + .004 : mix(cInk, cA, .22) * .45) + env(rf, .7) * .035;
  c = mix(c, black, m.x * .96); c += smoothstep(-.007, -.001, sdAt(P)) * .35 * env(rf, .2);
  done(c * .92);
}`,
};
const patch = {
  deep: [-0.007, 0.0125, 0.034, 0.4],
  keep: 'ccww',
  bake:
    bake +
    `${four}
vec3 thread(vec3 base, float x, float along, vec2 dir, vec2 p, float rnd){
  // x: -1..1 across, along: position on the thread
  float ply = sin((along * 9. + x * 2.4) * 2.2); vec3 n = normalize(vec3(vec2(-dir.y, dir.x) * (x * .95) + dir * ply * .16, sqrt(max(.04, 1. - x * x))));
  float dif = clamp(dot(n, normalize(vec3(-.5, .85, .75))) * .75 + .32, 0., 1.);
  vec3 c = base * (.9 + .2 * rnd) * (dif * 1.28 + .1) * (.82 + .18 * ply); return c;
}
void main(){
  vec2 p = uv; float aa = fwidth(p.x), wob = (vn(p * 46.) - .5) * .004; vec2 B = vec2(.5, .6);
  float sd = box(p, B, .055) + wob; if (edge < .5 || edge > 1.95) sd = max(sd, stamp(p)); float cover = smoothstep(aa, -aa, sd);
  if (sd > aa * 3.) { o0 = o1 = o3 = vec4(0.); o2 = vec4(0., 0., rim_(sd), lay(0.)); return; }
  vec3 c, base; float bw = .043; float hh = -.007; vec2 shine = vec2(0.), way = vec2(.70710678);
  if (sd > -bw) {
    // Overlocked edge: thick threads wrapped around the rim.
    vec2 q = abs(p) - (B - .055); float s; vec2 dir;
    if (q.x > 0. && q.y > 0.) { float a = atan(q.y, q.x); s = a * .04; dir = normalize(q) * sign(p); } else if (q.x > q.y) { s = p.y; dir = vec2(sign(p.x), 0.); } else { s = p.x; dir = vec2(0., sign(p.y)); }
    float x = (sd + bw * .5) / (bw * .5), k = (s + x * .0045) * 118., id = floor(k), f = fract(k) * 2. - 1.;
    base = cInk; if (isDark > .5) base = cA;
    c = thread(base, f * .92, x * .45, dir, p, h1(vec2(id, 3.)));
    float roll = sqrt(max(0., 1. - x * x)); hh = x > 0. ? .012 * roll : mix(-.007, .012, roll); vec3 rn = vec3(dir * x * .8, roll); float lit = .38 + .85 * clamp(dot(normalize(rn), normalize(vec3(-.45, .8, .8))), 0., 1.) + .1; c *= lit; shine.x = lit * (1. - .75 * f * f * .8464); way = dir;
  } else {
    float inshade = smoothstep(-bw - .022, -bw, sd);
    vec2 q = (p + vec2(.46, .56)) / .023; vec2 id = floor(q), f = fract(q) - .5; vec2 guv = vec2((id.x + .5) / 40., 1. - (id.y + .5) / 48.7);
    float rnd = h1(id), r2 = h1(id + 9.); f += (vec2(rnd, r2) - .5) * .07;
    vec4 g = texture(grid, guv); base = pow(g.rgb, vec3(2.2));
    // Canvas under the stitches
    vec2 w = (p + vec2(.46, .56)) / .023 * 2.; float over = mod(floor(w.x) + floor(w.y), 2.); vec2 wf = fract(w) * 2. - 1.; vec3 cloth = pow(cPaper, vec3(1.)) * (isDark > .5 ? .5 : .62) * (.55 + .45 * sqrt(max(0., 1. - (over > .5 ? wf.x * wf.x : wf.y * wf.y))));
    cloth *= smoothstep(.08, .24, length(abs(f) - .5)) * .8 + .2; c = cloth * .5;
    if (g.a > .5) {
      float s2 = .70710678; vec2 u = vec2(f.x + f.y, f.y - f.x) * s2; // u.x along "/", u.y across it
      float wd = .235, len = .665;
      float under = abs(u.x) / wd, uEnd = abs(u.y) / len; float mUnder = smoothstep(1.06, .94, under) * smoothstep(1.02, .94, uEnd);
      vec3 ct = thread(base, clamp(u.x / wd, -1., 1.), u.y, vec2(-s2, s2), p, rnd); float k1 = mix(.45, 1., smoothstep(.9, 1.7, abs(u.y) / wd)); ct *= k1; c = mix(c, ct, mUnder); shine.y = k1 * mUnder * (1. - .75 * min(1., under * under)); hh = mix(hh, -.001 + .002 * (1. - under * under), mUnder);
      float top = abs(u.y) / wd, tEnd = abs(u.x) / len; float mTop = smoothstep(1.06, .94, top) * smoothstep(1.02, .94, tEnd);
      vec3 cu = thread(base, clamp(u.y / wd, -1., 1.), u.x, vec2(s2, s2), p, r2); float k2 = 1. - .45 * smoothstep(.6, 1., tEnd); cu *= k2; c = mix(c, cu, mTop); shine = vec2(k2 * mTop * (1. - .75 * min(1., top * top)), shine.y * (1. - mTop)); hh = mix(hh, .003 + .002 * (1. - top * top) - .003 * tEnd * tEnd, mTop);
    }
    float lit = (1. - .6 * inshade) * (.93 + .14 * vn(p * 7.)); c *= lit; shine *= lit;
    // The name in satin stitch: threads side by side over a pad, so that the letters stand up and shine.
    vec2 fuv = vec2(p.x + .5, .5 - p.y / 1.2), k = vec2(.0045, 0.); float word = texture(label, fuv).r, round_ = textureLod(label, fuv, 2.5).r;
    c *= 1. - .55 * textureLod(label, fuv + vec2(-.006, -.007), 3.).r * (1. - word);
    if (word > 0.) {
      vec2 lean = -vec2(textureLod(label, fuv + k, 2.5).r - textureLod(label, fuv - k, 2.5).r, textureLod(label, fuv - k.yx, 2.5).r - textureLod(label, fuv + k.yx, 2.5).r); vec2 dir = normalize(vec2(1., .32)), side = vec2(-dir.y, dir.x);
      float t = dot(p, side) / .0066, id2 = floor(t), x = fract(t) * 2. - 1., soft = clamp(1.4 - fwidth(t) * 1.6, 0., 1.), rnd2 = h1(vec2(id2, 5.)); vec3 yarn = isDark > .5 ? cInk : cPaper;
      vec3 n = normalize(vec3(lean * 1.1 + side * x * .75 * soft, 1.)); float dif = clamp(dot(n, normalize(vec3(-.45, .85, .9))), 0., 1.); vec3 cs = yarn * (.50 + .66 * dif) * (1. - .20 * soft * x * x) * (.93 + .12 * rnd2) * mix(.72, 1., smoothstep(.35, .8, round_));
      c = mix(c, cs, word); base = mix(base, yarn, word); shine = mix(shine, vec2((1. - .6 * x * x) * .55, 0.), word); way = mix(way, dir, step(.5, word)); hh = mix(hh, .005 + .007 * round_, word); }
  }
  o0 = vec4(enc(c), 1.); o1 = vec4(enc(base * .55 + .1), 1.); o2 = vec4(shine / 1.4, rim_(sd), lay(hh)); o3 = vec4(way * .5 + .5, 0., 1.);
}`,
  light:
    light +
    `vec2 SH(vec2 t){ return textureLod(g2, t, 0.).zw; }
float bend(vec2 p){ return 0.; }
vec3 wall(vec2 p, float z, vec2 n){ // the threads of the edge go round it
  vec2 q = abs(p) - (vec2(.5, .6) - .055); float s = q.x > 0. && q.y > 0. ? atan(q.y, q.x) * .04 : q.x > q.y ? p.y : p.x, f = fract(s * 118.) * 2. - 1.; vec3 c = isDark > .5 ? cA : cInk;
  return c * (.25 + .95 * lit(vec3(n, .5 - z / DP.z))) * (1. - .55 * f * f) * mix(1., .55, z / DP.z); }
float glint(vec2 dir, vec3 H){ float th = dot(normalize(tilt() * vec3(dir, 0.)), H); return pow(max(0., 1. - th * th), 34.); }
void main(){
  if (!hit()) return; vec4 m = at(g2); vec2 p = P, way = normalize(at(g3).xy - .5); vec3 H = normalize(normalize(tilt() * vec3(-.5, .85, .75)) + view(p));
  vec3 c = dec(at(g0).rgb) + dec(at(g1).rgb) * (m.x * glint(way, H) + m.y * glint(vec2(-way.y, way.x), H)) * 1.4 * .42 * V0.x;
  c *= 1.18 + .18 * dot(T, vec2(-.6, .8)); done(c * mix(1., shade(), .75));
}`,
};
const enamel = {
  deep: [-0.011, 0, 0.058, 0.38],
  keep: 'Ncv',
  bake:
    bake +
    `${three}
// Art deco sunrise: one ray per block of the page, one wave per section, wires between them. Returns minus the distance to the nearest wire.
float swell(float y, float x, float k){ return y + R[2].y * sin(x * (9. + k) + seed + k * 1.7) + .006 * sin(x * 21. + k * 3.); }
float cells(vec2 p, out int id){
  vec2 S = vec2(clamp(C0.x, -.17, .17), clamp(C0.y, .0, .2)); float r = length(p - S), Rs = R[1].y, top = swell(R[0].x, p.x, 0.), d;
  if (p.y > top) {
    if (r < Rs) { id = 0; d = Rs - r; } else { float n = float(N) , st = 2. * PI / n, a = atan(p.y - S.y, p.x - S.x) + PI * .5 + st * .5, k = floor(a / st), f = a - k * st; id = 100 + int(k); d = min(r - Rs, r * sin(min(f, st - f)));
      float ring = Rs + .055; if (r < ring) { id = 1; d = min(r - Rs, ring - r); } else d = min(d, r - ring); }
    d = min(d, p.y - top);
  } else { d = top - p.y; id = 200; for (int i = 1; i < int(kind); i++) { float y = swell(R[i].x, p.x, float(i)); if (p.y < y) { id = 200 + i; d = y - p.y; } else { d = min(d, p.y - y); break; } } }
  return -d;
}
float tintOf(int id){ return id == 0 ? 2. : id == 1 ? 0. : id < 200 ? (id % 2 == 0 ? 3. : (id % 4 == 1 ? 4. : 3.6)) : M[id - 200].x; }
// Engine turning: the fine cuts in the metal under the enamel.
float guilloche(vec2 p, int id, bool in_){
  vec2 S = vec2(clamp(C0.x, -.17, .17), clamp(C0.y, .0, .2)), q = p - S; float r = length(q), a = atan(q.y, q.x);
  if (id == 0) return sin(a * 40. + 3.4 * sin(r * 62.)) * smoothstep(0., .02, r);
  if (id == 1) return sin(r * 760.);
  if (id < 200) return sin(r * 330. + 2.1 * sin(a * float(N) * 3.));
  return sin((p.y - .012 * sin(p.x * 9. + seed)) * 430. + 2. * sin(p.x * 74. + float(id) * 1.6));
}
void main(){
  vec2 p = uv; float aa = fwidth(p.x), sd = stamp(p), cover = smoothstep(aa, -aa, sd);
  if (sd > aa * 3.) { o0 = o1 = vec4(0.); o2 = vec4(rim_(sd), lay(0.), 0., 0.); return; }
  vec2 fuv = vec2(p.x + .5, .5 - p.y / 1.2), e = vec2(.0011, 0.);
  vec3 metal = V0.x < .5 ? vec3(1.,.74,.36) : V0.x < 1.5 ? vec3(.86,.87,.9) : vec3(.98,.56,.38);
  float field_ = box(p, vec2(.442, .542), .012); int id; float d = cells(p, id); bool in_ = d < 0.;
  float lab = texture(label, fuv).r, wire = .0036;
  float edge = min(-field_, abs(d) - wire * .0); bool isMetal = field_ > 0. || abs(d) < wire || lab > .3;
  vec3 c;
  if (isMetal) {
    vec2 g = vec2(0.); float lift = 0.;
    if (field_ > 0.) { g += vec2(stamp(p + e.xy) - stamp(p - e.xy), stamp(p + e.yx) - stamp(p - e.yx)) / .0022 * smoothstep(-.02, 0., sd); vec2 gi = vec2(box(p + e.xy, vec2(.442,.542), .012) - box(p - e.xy, vec2(.442,.542), .012), box(p + e.yx, vec2(.442,.542), .012) - box(p - e.yx, vec2(.442,.542), .012)) / .0022; g -= gi * smoothstep(.012, 0., field_); }
    else if (lab > .3) { vec2 k = vec2(.0016, 0.); g = -vec2(texture(label, fuv + k).r - texture(label, fuv - k).r, texture(label, fuv - k.yx).r - texture(label, fuv + k.yx).r) * .7; }
    else { int j; vec2 gd = vec2(cells(p + e.xy, j) - cells(p - e.xy, j), cells(p + e.yx, j) - cells(p - e.yx, j)) / .0022; g = gd * d / wire * 1.1; }
    vec3 n = normalize(vec3(g * .8 + (vec2(vn(p * vec2(30., 900.)), vn(p * vec2(900., 30.))) - .5) * .05, 1.)); o0 = vec4(n.xy, 0., 0.); o1 = vec4(enc(metal * (field_ < 0. && lab > .3 ? smoothstep(.30, .85, lab) * .95 + .05 : 1.)), 0.);
  } else {
    float gl = guilloche(p, id, in_); vec2 gg = vec2(guilloche(p + e.xy, id, in_) - guilloche(p - e.xy, id, in_), guilloche(p + e.yx, id, in_) - guilloche(p - e.yx, id, in_)) / .0022;
    float amp = id == 0 ? .0016 : id < 200 && id > 1 ? .0011 : .0010; vec3 n = normalize(vec3(-gg * amp * V0.y, 1.));
    float tk = tintOf(id); vec3 tint = tk > 4.5 ? mix(isDark > .5 ? cPaper : cInk, cA, .2) : col(tk); if (tk < .5) tint = vec3(.93,.92,.88); tint = clamp(tint, .012, .93);
    float wall = in_ ? -d : min(d, -field_); float depth = mix(.75, 1.5, smoothstep(0., .02, wall));
    c = pow(tint, vec3(depth * .82)) * 1.1;
    c *= .72 + .28 * smoothstep(0., .012, wall);
    // Clear glassy surface with a small meniscus at the wires.
    int j; vec2 gd = in_ ? vec2(cells(p + e.xy, j) - cells(p - e.xy, j), cells(p + e.yx, j) - cells(p - e.yx, j)) / .0022 : vec2(0.);
    vec3 nc = normalize(vec3(gd * .55 * smoothstep(-.022, 0., in_ ? d : -1.) + (vec2(vn(p * 5.), vn(p * 5. + 9.)) - .5) * .05, 1.)); o0 = vec4(n.xy, nc.xy); o1 = vec4(enc(c), .334);
  }
  o2 = vec4(rim_(sd), lay(isMetal ? 0. : DP.x), 0., 0.);
}`,
  light:
    light +
    `vec2 SH(vec2 t){ return textureLod(g2, t, 0.).xy; }
float bend(vec2 p){ return 0.; }
vec3 wall(vec2 p, float z, vec2 n){ vec3 metal = V0.x < .5 ? vec3(1.,.74,.36) : V0.x < 1.5 ? vec3(.86,.87,.9) : vec3(.98,.56,.38); float k = z / DP.z; return metal * (env(bounce(p, normalize(vec3(n + (vn(p * 300.) - .5) * .05, .25 + .5 * smoothstep(.25, 0., k)))), .25) * .8 + .10) * mix(1., .55, k); }
void main(){
  if (!hit()) return; vec2 p = P; vec4 a = at(g0), b = vec4(at(g1).rgb, exact(g1, 0.).w); vec3 c = dec(b.rgb), n = up(b.w < .2 ? a.xy : under(g0, .016).xy); // the carved metal lies deeper than the surface of the enamel
  if (b.w < .2) c *= env(bounce(p, n), .1) * .95 + .06;
  else if (b.w < .5) { vec3 nc = up(a.zw); c *= env(bounce(p, n), .3) * vec3(.95,.93,.9) + .16; c += env(bounce(p, nc), .04) * (.045 + .9 * fres(p, nc)); c *= shade(); }
  done(c);
}`,
};
const tile = {
  deep: [-0.013, 0, 0.065, 0.36],
  keep: 'nccw',
  bake:
    bake +
    `${four}
vec3 vor(vec2 p){ vec2 n = floor(p), f = fract(p); float a = 8., b = 8.; for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 g = vec2(i, j), o = vec2(h1(n + g), h1(n + g + 17.)); float d = length(g + o - f); if (d < a) { b = a; a = d; } else if (d < b) b = d; } return vec3(a, b, b - a); }
const vec2 F = vec2(.499, .599); // whole tiles up to the very edge
// d: distance to the edge of the tile, id: which tile, ce: its middle, part: second glaze inside one tile
void piece(vec2 p, out float d, out vec2 id, out vec2 ce, out float part){
  float n = V0.y, S = 2. * F.x / n; part = 0.; vec2 q = p + F;
  if (V0.x < .5 || V0.x > 3.5) { vec2 s = vec2(S, 2. * F.y / floor(2. * F.y / S + .5)); id = floor(q / s); ce = (id + .5) * s - F; vec2 f = p - ce; float a = (h1(id + 40.) - .5) * .035; f = mat2(cos(a), -sin(a), sin(a), cos(a)) * f; vec2 g = s * .5 - abs(f); d = min(g.x, g.y);
    if (V0.x > 3.5) { float t = floor(h1(id + 8.) * 4.); vec2 c = (vec2(mod(t, 2.), floor(t / 2.)) - .5) * s; float r = length(f - c) - S * (h1(id + 2.) < .3 ? .5 : .985); float w = fwidth(uv.x) * .8; part = smoothstep(w, -w, r); } }
  else if (V0.x < 1.5) { vec2 s = vec2(S * .5, S * 2.); float col_ = floor(q.x / s.x); float off = mod(col_, 2.) * .5; s.y = 2. * F.y / floor(2. * F.y / s.y + .5); id = vec2(col_, floor(q.y / s.y + off)); ce = vec2((col_ + .5) * s.x, (id.y + .5 - off) * s.y) - F; vec2 g = s * .5 - abs(p - ce); d = min(g.x, g.y); }
  else if (V0.x < 2.5) { vec2 r = vec2(S, S * 1.7320508), h = r * .5, a = mod(p, r) - h, b = mod(p - h, r) - h; vec2 g = dot(a, a) < dot(b, b) ? a : b; ce = p - g; id = floor(ce / h + .5); g = abs(g); d = S * .5 - max(dot(g, vec2(.5, .8660254)), g.x); }
  else { float R = S * .5; d = 9.; float top = ceil((p.y + R) / R); id = vec2(0.); ce = p; for (int k = 0; k < 4; k++) { float row = top - float(k), o = mod(row, 2.) * .5, x = floor(p.x / S - o + .5) + o; vec2 c = vec2(x * S, row * R); float r = length(p - c); if (r < R) { d = min(d, R - r); id = vec2(x * 2., row); ce = c - vec2(0., R * .5); break; } d = min(d, r - R); } }
  // The name gets a tile of its own, its neighbours are cut to fit.
  float pl = box(p - vec2(0., -.4625), vec2(V1.y, .076), .002); if (pl < 0.) { d = -pl; id = vec2(900.); ce = vec2(0., -.4625); part = 0.; } else d = min(d, pl);
}
float kind_(vec2 c, vec2 id, float part){
  float k = 0.; float best = 1.; for (int i = 0; i < N; i++) { vec2 q = c - R[i].xy; float m = min(R[i].z, R[i].w); if (M[i].x == 0.) { float r = length(q / (R[i].zw / m)) / m; if (r < 1.12) k = r < .42 ? 4. : r < .76 ? 3. : 2.; } else if (box(q, R[i].zw + .004, 0.) < 0.) k = M[i].x == 3. ? 4. : M[i].x == 1. ? 1. : M[i].y; }
  return k;
}
void main(){
  vec2 p = uv; float aa = fwidth(p.x), sd = stamp(p), cover = smoothstep(aa, -aa, sd);
  vec3 clay = vec3(.50,.36,.27);
  if (sd > aa * 3.) { o0 = o1 = o2 = vec4(0.); o3 = vec4(0., 0., rim_(sd), lay(0.)); return; }
  float d, part; vec2 id, ce, i2, c2; float p2, a, b, u, w; vec2 e = vec2(.0012, 0.); piece(p, d, id, ce, part); piece(p + e.xy, a, i2, c2, p2); piece(p - e.xy, b, i2, c2, p2); piece(p + e.yx, u, i2, c2, p2); piece(p - e.yx, w, i2, c2, p2); vec2 gd = vec2(a - b, u - w) / .0024; gd /= max(1., length(gd));
  float near = -sd - .001, joint = d; if (near < d) { d = near; gd = -vec2(stamp(p + e.xy) - stamp(p - e.xy), stamp(p + e.yx) - stamp(p - e.yx)) / .0024; }
  bool plate = id.x > 899.; float k = plate ? 0. : kind_(ce, id, part); vec2 idp = id;
  vec3 ground = isDark > .5 ? mix(cPaper, cA, .10) + .006 : mix(cPaper, vec3(.90,.88,.83), .5), inkc = isDark > .5 ? mix(cInk, vec3(.9,.88,.83), .4) : mix(cInk, cA, .22); vec3 base = k < .5 ? ground : k < 1.5 ? inkc : k < 2.5 ? cA : k < 3.5 ? cB : cC;
  if (V0.x > 3.5 && !plate) base = mix(base, k < .5 ? mix(ground, isDark > .5 ? cInk : cA, isDark > .5 ? .07 : .15) : k < 1.5 ? cA : k < 2.5 ? cC : cA, part);
  float r1 = h1(idp + 1.3), r2 = h1(idp + 5.1); vec2 loc = p - ce;
  // Hand cut tiles: every one leans a little, its glaze is thinner at the rim and never quite the same colour.
  float round_ = smoothstep(.0095, .0005, d); vec2 wav = (vec2(vn(p * 30. + id), vn(p * 30. + 60. + id)) - .5) * .13 + (vec2(vn(p * 9.), vn(p * 9. + 30.)) - .5) * .06; vec3 n = normalize(vec3(-gd * round_ * .85 + wav + (vec2(r1, r2) - .5) * .13 + loc * .7, 1.));
  float pool = smoothstep(0., .011, d), mott = vn(p * 60. + id) * .45 + vn(p * 15. + id * 3.) * .55; vec3 glaze = pow(clamp(base, .012, .92), vec3(mix(1.45, .94, pool) + (mott - .5) * .40 + (r1 - .5) * .55)); glaze *= .90 + .20 * r2; glaze = mix(clay * .8, glaze, smoothstep(0., .0036, d) * .7 + .3);
  vec3 vv = vor(p * 34. + 3. * vec2(vn(p * 20.), vn(p * 20. + 8.))); glaze *= 1. - smoothstep(.04, .0, vv.z) * (.35 + .4 * vn(p * 8.)) * .75 * V0.w; glaze *= 1. - .35 * step(.985, h1(floor(p * 240.))) * (1. - V0.z * .6);
  float lab = plate ? texture(label, vec2(p.x + .5, .5 - p.y / 1.2)).r : 0.; glaze = mix(glaze, isDark > .5 ? cInk * .85 : mix(cInk, cA, .15) * .7, lab);
  float g0 = .0019, m = smoothstep(g0 - aa, g0 + aa, d); vec3 grout = mix(vec3(.62,.59,.54), vec3(.075,.072,.07), V1.x) * (.62 + .3 * vn(p * 300.) + .2 * vn(p * 90.)); 
  o0 = vec4(n.xy, 0., 0.); o1 = vec4(enc(glaze * m), 1.); o2 = vec4(enc(grout * (1. - m)), 1.); o3 = vec4(m, 0., rim_(sd), lay(DP.x * (1. - sqrt(smoothstep(0., .010, joint))) * smoothstep(.002, .010, -sd)));
}`,
  light:
    light +
    `vec2 SH(vec2 t){ return textureLod(g3, t, 0.).zw; }
float bend(vec2 p){ return 0.; }
vec3 wall(vec2 p, float z, vec2 n){ float k = z / DP.z, drip = .18 + .16 * vn(p * 34.); vec3 clay = vec3(.50,.36,.27) * (.70 + .45 * vn(vec2(p.x + p.y, z) * 160.)); vec3 g = isDark > .5 ? mix(cPaper, cA, .10) : mix(cPaper, vec3(.90,.88,.83), .5); return mix(g, clay, smoothstep(drip - .03, drip + .03, k)) * (.28 + .85 * lit(vec3(n, .25))) * mix(1., .6, k); }
void main(){
  if (!hit()) return; vec4 m = at(g3); vec2 p = P; vec3 c = dec(at(g2).rgb);
  if (m.x > 0.) { vec3 n = up(at(g0).xy); float dif = clamp(dot(normalize(tilt() * n), normalize(vec3(-.45, .85, .7))), 0., 1.); c += dec(at(g1).rgb) * (.40 + .74 * dif) + m.x * env(bounce(p, n), mix(.65, .035, V0.z)) * (mix(.02, .055, V0.z) + .85 * V0.z * fres(p, n)); }
  done(c * shade());
}`,
};
const pearl = {
  deep: [0, 0.001, 0.05, 0.36],
  keep: 'NNcw',
  bake:
    bake +
    `${four}float ves(vec2 p, float l, float w){ // leaf from (0,0) to (l,0)
  float x = p.x / l; if (x < 0. || x > 1.) return length(p - vec2(clamp(p.x, 0., l), 0.)); return abs(p.y) - w * pow(4. * x * (1. - x), .75) * (1.15 - .4 * x); }
void main(){
  vec2 p = uv; float aa = fwidth(p.x), sd = stamp(p), cover = smoothstep(aa, -aa, sd);
  vec3 lac = isDark > .5 ? mix(cPaper, cA, .05) * .4 : mix(cInk, cA, .16) * .35; lac = clamp(lac, 0., .06);
  if (sd > aa * 3.) { o0 = o1 = o2 = vec4(0.); o3 = vec4(0., 0., rim_(sd), 0.); return; }
  float best = 1.; vec2 id = vec2(0.), dir = vec2(1., 0.); float vein = 0., gold = 0.; vec3 tintc = vec3(1.);
  // Frame of small slanted pieces.
  float o = box(p, vec2(.452, .552), .006), i_ = box(p, vec2(.424, .524), .004); float band = max(o, -i_);
  if (band < 0. && V0.w > .5) { bool v = abs(p.x) - .438 > abs(p.y) - .538; float t = v ? p.y : p.x, w = v ? p.x : p.y; float s = (t + (fract((w + 2.) / .028) - .5) * .014) / .0275; float k = floor(s); best = max(band + .0012, -(.5 - abs(fract(s) - .5)) * .0275 + .0016); id = vec2(k, v ? 11. : 12.) + sign(p) * 3.; }
  gold = max(gold, V0.w * smoothstep(aa, -aa, abs(i_ + .008) - .0011));
  bool blocked = false; float inR = -i_ - .012;
  for (int f = 0; f < N; f++) {
    vec2 q = p - R[f].xy; float r = length(q), Rf = R[f].z * 1.45, a = atan(q.y, q.x) + float(f); if (r > Rf * 1.12) continue; blocked = true;
    float n0 = Rf > .12 ? V0.x : max(6., floor(V0.x * .7)); float hit = 1.;
    for (int k = 0; k < 3; k++) { float kk = float(k), n = k == 2 ? max(6., n0 * .5) : n0, st = 2. * PI / n, aa2 = a + kk * st * .5, w = mod(aa2 + st * .5, st) - st * .5, ro = Rf * (1. - .27 * kk), ri = Rf * (k == 2 ? .16 : .34 - .02 * kk); vec2 u = vec2(r * cos(w), r * sin(w)); float len = ro - ri; float x = (u.x - ri) / len;
      float half_ = tan(st * .5) * (ri + len * .72) * .94; float pd; if (x < 0. || x > 1.) pd = .02; else { float prof = x < .72 ? mix(.42, 1., smoothstep(0., .72, x)) : sqrt(max(0., 1. - pow((x - .72) / .28, 2.))); pd = (abs(u.y) - half_ * prof) * .8; pd = max(pd, (x - 1.) * len); }
      if (pd < .003) { best = 1.; vein = 0.; hit = pd + .0016; best = hit; id = vec2(floor((aa2 + st * .5) / st) + kk * 20., float(f) * 7. + 31.); vein = smoothstep(.0011 + aa, .0011, abs(u.y)) * step(.12, x) * step(x, .8); float si = abs(fract((abs(u.y) - x * len * .55) / .011) - .5) * .011; vein = max(vein, smoothstep(.0008 + aa, .0008, si) * step(.2, x) * step(x, .9) * .6); tintc = mix(vec3(1.), (f == 0 ? cA : f % 2 == 1 ? cB : cC) + .25, k == 1 ? .55 : .12); } }
    float core = r - Rf * .15; if (core < .002) { best = 1.; gold = smoothstep(aa, -aa, core); }
  }
  if (!blocked && inR > 0. && p.y > -.345) for (int f = 0; f < N; f++) {
    // Vines run from flower to flower, a leaf for every line of text around.
    int g = f + 1 < N ? f + 1 : 0; if (N < 2) break; vec2 A = R[f].xy, B = R[g].xy, ab = B - A; float L = length(ab); if (f + 1 >= N && N < 3) break; vec2 u = ab / L, v = vec2(-u.y, u.x), q = p - A; float t = dot(q, u) / L; if (t < 0. || t > 1.) continue; float sgn = f % 2 == 0 ? 1. : -1., amp = .16 * L * sgn; float off = amp * sin(t * PI) + .018 * sin(t * L * 42.), slope = amp * PI / L * cos(t * PI) + .75 * cos(t * L * 42.); float y = (dot(q, v) - off), dist = abs(y) / sqrt(1. + slope * slope); gold = max(gold, smoothstep(aa, -aa, dist - .0016));
    float m = floor(L / .038); for (int z = -1; z <= 1; z++) { float kk = floor(t * m) + float(z) + .5, tk = kk / m; if (tk < 0. || tk > 1.) continue; float ok = amp * sin(tk * PI) + .018 * sin(tk * L * 42.); vec2 root = u * tk * L + v * ok; float sd_ = mod(floor(kk), 2.) < .5 ? 1. : -1.; float an = sd_ * .95; vec2 ld = u * cos(an) + v * sin(an), lq = q - root; vec2 lu = vec2(dot(lq, ld), dot(lq, vec2(-ld.y, ld.x))); float len = .042 + .014 * h1(vec2(kk, float(f))); float ld_ = ves(lu, len, .0085); if (ld_ < best) { best = ld_; id = vec2(kk, float(f) + 71.); vein = smoothstep(.0009 + aa, .0009, abs(lu.y)) * step(.004, lu.x); tintc = vec3(.85,1.,.92); } }
  }
  // Lacquer: many clear coats over a dark ground, gold dust thicker where the page is dense.
  vec2 fuv = vec2(p.x + .5, .5 - p.y / 1.2); float den = texture(field, fuv).r; vec2 dc = floor(p * 260.), df = fract(p * 260.) - .5; float hh = h1(dc); float dust = step(1. - (.10 * smoothstep(.15, 1., den) + .004) * V0.y, hh) * smoothstep(.42, .2, length(df + (vec2(h1(dc + 2.), h1(dc + 4.)) - .5) * .4)) * step(0., inR) * step(texture(label, fuv, 4.).r, .02);
  vec3 nd = normalize(vec3((vec2(h1(dc + 8.), h1(dc + 9.)) - .5) * .9, 1.));
  float mk = smoothstep(aa, -aa, best), lab = texture(label, fuv).r, gw = 1. - (1. - gold * (1. - mk)) * (1. - lab);
  // One piece of shell: its lean, the direction it grew in and the phase of its colour.
  float a = h1(id) * 6.28, r1 = h1(id + 5.); vec2 u = vec2(cos(a), sin(a)); vec3 n = normalize(vec3(u * .13 + (vec2(vn(p * 40. + id), vn(p * 40. + id + 50.)) - .5) * .16, 1.));
  float grow = vn(p * 26. + id * 7.) * .55 + .10 * sin(dot(p, u) * 420. + 5. * vn(p * 30.)), ph = grow + r1 * .6;
  tintc *= (1. - .62 * vein) * mix(.55, 1., smoothstep(0., -.004, best));
  vec3 ng = normalize(vec3((vec2(vn(p * 160.), vn(p * 160. + 7.)) - .5) * mix(.5, .16, lab), 1.)); if (dust > 0. && gw < .01) ng = nd;
  vec2 gs = vec2(stamp(p + vec2(.002, 0.)) - stamp(p - vec2(.002, 0.)), stamp(p + vec2(0., .002)) - stamp(p - vec2(0., .002))) / .004; vec3 nc = normalize(vec3(gs * smoothstep(-.016, 0., sd) * .8 + (vec2(vn(p * 3.), vn(p * 3. + 9.)) - .5) * .03, 1.));
  o0 = vec4(n.xy, ng.xy); o1 = vec4(nc.xy, fract(ph), floor(a / 6.2832 * 63.99) * 32. + floor(r1 * 31.99)); o2 = vec4(enc(tintc), dust); o3 = vec4(mk, gw, rim_(sd), 0.);
}`,
  light:
    light +
    `vec2 SH(vec2 t){ return textureLod(g3, t, 0.).zw; }
float bend(vec2 p){ return 0.; }
vec3 wall(vec2 p, float z, vec2 n){ vec3 lac = isDark > .5 ? mix(cPaper, cA, .05) * .4 : mix(cInk, cA, .16) * .35, v = normalize(vec3(n, .2 + .8 * smoothstep(.3, 0., z / DP.z))); return clamp(lac, 0., .06) * .8 + env(bounce(p, v), .08) * (.05 + .5 * fres(p, v)); }
void main(){
  if (!hit()) return;
  // Under many coats of clear lacquer: the shell lies deepest, the gold above it, the shine is on the surface.
  const float DEEP = .016; vec2 p = P; vec4 m = vec4(under(g3, DEEP).x, under(g3, DEEP * .4).y, 0., 0.), b = vec4(under(g2, DEEP).rgb, exact(g2, DEEP * .4).w), a = vec4(under(g0, DEEP).xy, under(g0, DEEP * .4).zw), e = vec4(at(g1).xy, exact(g1, DEEP).zw); vec3 lac = isDark > .5 ? mix(cPaper, cA, .05) * .4 : mix(cInk, cA, .16) * .35; lac = clamp(lac, 0., .06); vec3 metal = vec3(1., .72, .34), c = lac * (1. + .3 * vn(p * 4.));
  if (b.w > .3) c += b.w * metal * env(bounce(p, up(a.zw)), .2) * .55;
  if (m.x > 0.) {
    float an = (floor(e.w / 32.) + .5) / 64. * 6.2832, r1 = mod(e.w, 32.) / 31.; vec2 u = vec2(cos(an), sin(an)); vec3 rf = bounce(p, up(a.xy)); float ph = dot(rf.xy, u) * 1.5 + rf.y * .55 + e.z;
    vec3 ir = .56 + .44 * cos(6.2832 * (ph + vec3(0., .36, .70))); ir = mix(vec3(dot(ir, vec3(.3,.5,.2))), ir, V0.z) * vec3(.98,1.,.98);
    c = mix(c, (ir * (.46 + .25 * r1) + min(env(rf, .16), vec3(1.6)) * ir * .55) * dec(b.rgb), m.x);
  }
  if (m.y > 0.) c = mix(c, metal * (env(bounce(p, up(a.zw)), .3) * .8 + .17), m.y);
  vec3 nc = up(e.xy); c += env(bounce(p, nc), .015) * (.035 + .9 * fres(p, nc)); done(c);
}`,
};
// Watercolour. V0: mist, blooms, time (0 day, 1 dawn, 2 night), snow. V1: paint (0 site, 1 indigo, 2 sepia, 3 green).
// field: outlines of the ridges in rows, R: base and height of every ridge, far to near, M[0]: the sun and which ridge is the main one. label: red brush lettering, green firs.
const water = {
  deep: [0, 0.001, 0.014, 0.4],
  keep: 'ncw',
  bake:
    bake +
    `${three}float fb(vec2 p){ return vn(p) * .5 + vn(p * 2.03 + 7.) * .27 + vn(p * 4.1 + 3.) * .15 + vn(p * 8.3) * .08; }
float ridge(int i, float x){ return R[i].x + R[i].y * textureLod(field, vec2(clamp(x / .94 + .5, .002, .998), (float(i) + .5) / 8.), 0.).r; }
// Paint is a filter over white paper: twice the amount lets the square of the light through.
vec3 glaze(vec3 c, vec3 paint, float much){ return c * pow(clamp(paint, .02, .97), vec3(max(much, 0.))); }
float tooth(vec2 p){ return vn(p * 190.) * .45 + vn(p * 380. + 5.) * .40 + vn(p * 80.) * .15; }
void main(){
  vec2 p = uv; float aa = fwidth(p.x), sd = stamp(p), cover = smoothstep(aa, -aa, sd);
  if (sd > aa * 3.) { o0 = o1 = vec4(0.); o2 = vec4(0., 0., rim_(sd), 0.); return; }
  vec3 sheet = vec3(.92,.90,.845) * (.98 + .04 * vn(p * 40.)), c = sheet; float g = tooth(p), grain = 1. + (g - .5) * .75;
  vec3 A = cA, B = cB, C = cC, K = isDark > .5 ? mix(cPaper, cA, .25) : mix(cInk, cA, .25);
  if (V1.x > .5) { if (V1.x < 1.5) { A = vec3(.055,.13,.30); B = vec3(.16,.32,.52); C = vec3(.45,.60,.72); K = vec3(.012,.026,.075); } else if (V1.x < 2.5) { A = vec3(.30,.13,.045); B = vec3(.50,.29,.13); C = vec3(.74,.55,.34); K = vec3(.06,.022,.010); } else { A = vec3(.07,.22,.12); B = vec3(.22,.40,.30); C = vec3(.52,.68,.62); K = vec3(.012,.055,.035); } }
  // The painted field takes almost the whole sheet. Its border is a brush stroke, wet in some places and dry in others; below, the paint runs out into bare paper.
  const vec2 O = vec2(0., .0275), Z = vec2(.463, .535); float dry = tooth(p * vec2(.55, 1.) + 3.), win = box(p - O, Z - .010, .010) + (fb(p * 9. + seed) - .5) * .026 + (g - .5) * .006, in_ = smoothstep(aa * 1.5, -aa * 1.5, win); in_ *= 1. - smoothstep(-.040, -.004, win) * smoothstep(.52, .70, dry) * .85;
  float low = p.y + .335 + (fb(vec2(p.x * 5., p.y * 9.) + seed) - .5) * .20, wash = smoothstep(-.03, .10, low); float rim = exp(-pow((win + .004) / .0035, 2.)) * .45 * wash;
  if (win < .01) {
    vec2 w = p + (vec2(fb(p * 3. + seed), fb(p * 3. + 31. + seed)) - .5) * .16 * V0.y; float up_ = clamp((p.y + .1) / .65, 0., 1.);
    // Sky: a wet wash that runs out towards the mountains, clouds left white, blooms where water crept back.
    float cl = fb(w * vec2(3.2, 6.) + seed * 1.7), bl = fb(w * 5. + seed * .6), b0 = abs(bl - .5), bloom = (smoothstep(.02, .0, b0) * .45 - smoothstep(.10, .0, bl - .5) * .16 * step(.5, bl)) * V0.y;
    bool night = V0.z > 1.5; vec2 s0 = p - M[0].xy; float sl = length(s0) + (fb(p * 22.) - .5) * .008, sr = night ? .046 : .052, disc = smoothstep(.003, -.003, sl - sr);
    vec3 sky = c, blue = night ? mix(K, A, .22) : mix(C, B, .55); float much = night ? .55 + .55 * up_ : .18 + .60 * up_; much *= 1. - smoothstep(.46, .64, cl) * (night ? .45 : .80); much = much * (.80 + .45 * bl) + bloom * (.25 + much * .5);
    if (night) much *= 1. - .45 * exp(-max(0., sl - sr) * 16.); sky = glaze(sky, blue, max(0., much) * grain * (1. - disc));
    if (!night) { sky = glaze(sky, mix(A, vec3(1.,.50,.14), V0.z > .5 ? .85 : .70), disc * (.62 + .25 * smoothstep(sr - .012, sr, sl)) * grain); if (V0.z > .5) sky = glaze(sky, vec3(.98,.50,.30), (.65 * exp(-pow((p.y - .06) / .20, 2.)) + .25 * exp(-sl * 6.)) * (.7 + .6 * bl) * (1. - disc)); }
    c = sky; float n1 = float(N) - 1.; vec2 rag = (vec2(vn(p * 95.), vn(p * 95. + 13.)) - .5) * .005;
    for (int i = 0; i < N; i++) {
      float t = float(i) / n1, x = p.x + rag.x, top = ridge(i, x), d = top - p.y + rag.y; float m = smoothstep(-aa, aa, d); if (m <= 0.) continue;
      vec3 paint = mix(mix(C, B, .65), mix(A, K, .30), smoothstep(0., 1., t)); if (i == N - 1) paint = mix(A, K, .62); if (night) paint = mix(paint, K, .35);
      float var = fb(w * 6. + float(i) * 9.), fall = mix(.34, .11, V0.x) * (1. + .5 * t), body_ = mix(1., mix(.65, .10, V0.x), smoothstep(0., fall, d)); if (i == N - 1) body_ = mix(1., .55, smoothstep(0., .20, d)); body_ *= wash;
      float much2 = mix(.42, 1.25, t) * (.62 + .75 * var);
      // Light comes from the side of the sun: slopes that fall away from it get a second layer with a hard edge.
      float to = sign(M[0].x), bend = (vn(vec2(p.x * 9. + to * p.y * 13., p.y * 13.) + float(i) * 5.) - .5) * .085 + (vn(vec2(p.x * 40. + to * p.y * 34., p.y * 22.) + float(i)) - .5) * .040; float sx = x - to * d * .30 + bend * smoothstep(0., .07, d), sl2 = (ridge(i, sx + .011) - ridge(i, sx - .011)) / .022 / max(R[i].y * 6., .5) * to;
      float dark_ = smoothstep(.10, .16, sl2); float veil = 1. - smoothstep(fall * .5, fall * 1.5, d) * V0.x;
      bool main_ = float(i) == M[0].z; float white_ = main_ ? smoothstep(.02, -.01, d - V0.w * .17 * (.55 + .9 * vn(vec2(p.x * 24., 3.) + seed)) + (vn(p * 48.) - .5) * .05) * step(.01, V0.w) : 0.;
      float layer = much2 * body_ * (1. - .93 * white_) + dark_ * veil * wash * (main_ ? .95 : .55) * (1. - .45 * white_) * (.6 + .5 * var); layer += .40 * wash * exp(-d / .0035) * (1. - white_ * .6) + .22 * exp(-pow((low - .012) / .006, 2.)) * V0.y + bloom * .35 * (1. - white_);
      c = mix(c, glaze(sheet, paint, max(0., layer) * grain), m);
    }
    float fir = texture(label, vec2(p.x + rag.x * .5 + .5, .5 - (p.y + rag.y * .5) / 1.2)).g; c = mix(c, glaze(sheet, mix(A, K, .80), 1.35 * wash * (.7 + .6 * fb(p * 14.)) * grain), smoothstep(.35, .65, fir));
    c = glaze(c, mix(A, K, .3), rim * (1. - .4 * g)); c = mix(sheet, c, in_);
  }
  // A few drops that fell off the brush, and the name in the darkest paint.
  for (int i = 0; i < 7; i++) { vec2 s = vec2(float(i) + 3., seed); float a = h1(s) * 6.2832; vec2 o = O + vec2(cos(a), sin(a)) * vec2(.44, .40) * (.95 + .10 * h1(s + 1.)) + vec2(0., -.10); float r = .0022 + .006 * pow(h1(s + 2.), 3.), l = length(p - o) + (vn(p * 120.) - .5) * .002; c = glaze(c, i % 2 == 0 ? A : B, smoothstep(aa, -aa, l - r) * (.45 + .5 * smoothstep(r * .5, r, l)) * step(.0, sd * -1. - .01)); }
  vec2 luv = vec2(p.x + .5 + (vn(p * 70.) - .5) * .003, .5 - p.y / 1.2); float pen = texture(label, luv).r, deep = textureLod(label, luv, 3.).r; if (pen > 0.) c = mix(c, glaze(sheet, mix(K, vec3(.02,.02,.03), .35), (.95 + .55 * fb(p * 11. + seed) + .35 * (1. - deep)) * (1. + (g - .5) * .35)), pen);
  vec2 e = vec2(.0018, 0.); vec2 gt = vec2(tooth(p + e.xy) - tooth(p - e.xy), tooth(p + e.yx) - tooth(p - e.yx)), gs = vec2(stamp(p + e.xy) - stamp(p - e.xy), stamp(p + e.yx) - stamp(p - e.yx)) / .0036;
  vec3 n = normalize(vec3(-gt * .55 + (vec2(vn(p * 2.6 + seed), vn(p * 2.6 + 9.)) - .5) * .26 + gs * smoothstep(-.012, 0., sd) * .35, 1.));
  o0 = vec4(n.xy, 0., 0.); o1 = vec4(enc(c), 0.); o2 = vec4(0., 0., rim_(sd), 0.);
}`,
  light:
    light +
    `vec2 SH(vec2 t){ return textureLod(g2, t, 0.).zw; }
float bend(vec2 p){ return .11 * p.x * p.x * p.x * p.x * 4. + .035 * p.y * p.y * (1. + p.x) + .022 * (vn(p * 2.6 + seed) - .5) - .010; } // painted wet, it never dries flat
vec3 wall(vec2 p, float z, vec2 n){ return vec3(.80,.78,.72) * (.36 + .60 * lit(vec3(n, .3))) * (.85 + .3 * vn(p * 180.)); }
void main(){
  if (!hit()) return; vec3 c = dec(at(g1).rgb);
  float d = clamp(dot(normalize(tilt() * up(at(g0).xy)), normalize(vec3(-.55, .70, .85))), 0., 1.); c *= vec3(.34,.355,.38) + vec3(1.06,1.03,.98) * d * d;
  done(c);
}`,
};
export const crumple = `// Crumpled paper: flat facets that lean against each other. Returns the lean and the distance to the nearest crease.
vec3 facet(vec2 p, float k){ vec2 q = p * k + seed, n = floor(q), f = fract(q), id = vec2(0.); float a = 8., b = 8.; for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 g = vec2(i, j), o = vec2(h1(n + g), h1(n + g + 17.)); float d = length(g + o - f); if (d < a) { b = a; a = d; id = n + g; } else if (d < b) b = d; } return vec3(vec2(h1(id + 3.), h1(id + 11.)) - .5, b - a); }
`;
// Receipt. V0: creases, print (0 black, 1 blue, 2 site), fading of the print, how much the marker covers. label: red print, green marker, blue the QR code.
const receipt = {
  deep: [0, 0.001, 0.003, 0.3],
  keep: 'ncw',
  bake:
    bake +
    `${three}${crumple}void main(){
  vec2 p = uv; float aa = fwidth(p.x), sd = stamp(p) + (edge > 7.5 && edge < 8.5 && abs(p.x) > .398 ? 0. : (vn(p * 210.) - .5) * .0014 * smoothstep(.55, .57, abs(p.y))), cover = smoothstep(aa, -aa, sd);
  if (sd > aa * 3.) { o0 = o1 = vec4(0.); o2 = vec4(0., 0., rim_(sd), 0.); return; }
  float fib = vn(p * vec2(300., 90.)) * .5 + vn(p * vec2(90., 320.) + 7.) * .5; vec3 paper = mix(vec3(.93,.925,.90), isDark > .5 ? cA : cPaper, .10) * (.95 + .07 * fib);
  vec3 t = texture(label, vec2(p.x + .5, .5 - p.y / 1.2)).rgb;
  // The heat of the print head is never quite even: pale rows, a few dead dots.
  float row = vn(vec2(3., p.y * 95.)), head = vn(vec2(p.x * 160., 1.)), print = t.r * (1. - V0.z * (.25 + .5 * vn(p * 3.1 + seed)) ) * (.86 + .14 * row) * (.93 + .07 * head);
  vec3 ink = V0.y < .5 ? vec3(.030,.030,.036) : V0.y < 1.5 ? vec3(.050,.055,.23) : (isDark > .5 ? cA * .45 : cA * .7);
  vec3 pen = mix(cA, vec3(1.), .18) * 1.25; float mk = t.g * (.80 + .20 * vn(p * vec2(8., 190.))); vec3 c = paper * mix(vec3(1.), min(pen, vec3(1.)), mk * .85); c = mix(c, ink * .7, min(1., print * 1.12));
  // The code is read by a camera: nothing fades it, and its ink is dark whatever the colour of the print.
  c = mix(c, V0.y > .5 ? min(ink, vec3(.10)) * .6 : vec3(.016), t.b);
  vec3 f1 = facet(p + .02 * vn(p * 9.), 5.), f2 = facet(p + 3.1, 11.); float cr = V0.x, crease = (1. - smoothstep(0., .035, f1.z)) * .8 + (1. - smoothstep(0., .05, f2.z)) * .35;
  float fold = exp(-pow((p.y - .13) / .006, 2.)) * smoothstep(.1, .5, cr); float curl = smoothstep(.36, .62, abs(p.y));
  vec2 lean = (f1.xy * .40 + f2.xy * .24 + (vec2(vn(p * 7. + seed), vn(p * 7. + 40.)) - .5) * .5) * cr + vec2(p.x * .14, sin(p.y * 5.2 + seed) * .10 + sign(p.y) * curl * .42 + (p.y > .13 ? .05 : -.05) * smoothstep(.1, .5, cr)) + (vec2(vn(p * 130.), vn(p * 130. + 9.)) - .5) * .05;
  c *= 1. + crease * cr * .10; c = mix(c, paper * 1.05, (crease * .25 + fold * .5) * cr * print); c *= 1. - .16 * fold;
  vec3 n = normalize(vec3(lean, 1.)); o0 = vec4(n.xy, 0., 0.); o1 = vec4(enc(c), 0.); o2 = vec4(0., 0., rim_(sd), 0.);
}`,
  light:
    light +
    `vec2 SH(vec2 t){ return textureLod(g2, t, 0.).zw; }
// The same curl that the light shows: both ends bend back, a soft wave along the strip, a ridge at the fold.
float bend(vec2 p){ float t = clamp((abs(p.y) - .36) / .26, 0., 1.); return .022 - .07 * p.x * p.x + .0192 * cos(p.y * 5.2 + seed) - .11 * t * t * t * (1. - .5 * t) * 1.4 - .05 * abs(p.y - .13) * smoothstep(.1, .5, V0.x); }
vec3 wall(vec2 p, float z, vec2 n){ return vec3(.80,.79,.76) * (.45 + .5 * lit(vec3(n, .4))); }
void main(){
  if (!hit()) return; vec3 c = dec(at(g1).rgb), n = normalize(tilt() * up(at(g0).xy)); float d = clamp(dot(n, normalize(vec3(-.55, .70, .80))), 0., 1.);
  c *= vec3(.36,.375,.40) + vec3(1.02,.99,.95) * d * d; done(c);
}`,
};
// Glass bricks. V0: columns, rows, odd rows shifted, pattern (0 cloud, 1 ribs, 2 diamonds, 3 lens). V1: strength of the pattern, green of the glass, light behind, joint 0 light..1 dark.
/** `pane`: what is set into the wall in place of some of its blocks. */
export const blocks = (pane = '') =>
  bake +
  `${three}const vec2 F = vec2(.487, .587);
float relief(vec2 p, vec2 q, vec2 b, vec2 id){
  if (V0.w < .5) { vec2 a = id * 2.4, w = p + .012 * vec2(sin(p.y * 31. + a.x), sin(p.x * 27. + a.y)); return .0072 * (sin(w.x * 46. + w.y * 17. + a.x * 3.) + sin(w.y * 52. - w.x * 21. + a.y * 5.) + .55 * sin(w.x * 71. + w.y * 63. + a.x + a.y * 2.)); }
  if (V0.w < 1.5) return .0075 * sin(q.x / b.x * 21.99) * (mod(id.x + id.y, 2.) < 2. ? 1. : 0.);
  if (V0.w < 2.5) { vec2 r = vec2(q.x + q.y, q.x - q.y) * 24.; vec2 t = abs(fract(r) - .5); return .020 * (1. - max(t.x, t.y) * 2.); }
  return -.9 * dot(q, q);
}
void main(){
  vec2 p = uv; float aa = fwidth(p.x), sd = stamp(p), cover = smoothstep(aa, -aa, sd); vec3 cement = mix(vec3(.60,.59,.56), vec3(.085,.085,.09), V1.w);
  if (sd > aa * 3.) { o0 = o1 = vec4(0.); o2 = vec4(0., 1., rim_(sd), lay(0.)); return; }
  vec2 s = 2. * F / V0.xy, q = p + F; float row = clamp(floor(q.y / s.y), 0., V0.y - 1.), off = V0.z * mod(row, 2.) * .5, x = q.x / s.x + off, k = clamp(floor(x), 0., V0.x - 1. + ceil(off)), l = max(k - off, 0.), r = min(k + 1. - off, V0.x); vec2 id = vec2(k, row), b = vec2((r - l) * .5 * s.x, s.y * .5), ce = vec2((l + r) * .5 * s.x, (row + .5) * s.y) - F, z = p - ce;
  vec2 e = vec2(.0016, 0.), B = b - .0062; float d = -box(z, B, .016); vec2 g = -vec2(box(z + e.xy, B, .016) - box(z - e.xy, B, .016), box(z + e.yx, B, .016) - box(z - e.yx, B, .016)) / .0032; // inwards
  float rim = smoothstep(.030, .002, d), inner = exp(-pow((d - .031) / .0032, 2.));
  vec2 gr = vec2(relief(p + e.xy, z + e.xy, b, id) - relief(p - e.xy, z - e.xy, b, id), relief(p + e.yx, z + e.yx, b, id) - relief(p - e.yx, z - e.yx, b, id)) / .0032;
  vec2 bent = gr * V1.x * (V0.w > 2.5 ? 1. : .16) * smoothstep(.012, .034, d) + g * rim * .20 - z * .25; vec2 lean = -g * smoothstep(.020, .0, d) * .85 + z / b * .035 + gr * (V0.w > 2.5 ? .015 : .10) * V1.x + (vec2(h1(id + 2.), h1(id + 6.)) - .5) * .035;
  vec3 n = normalize(vec3(lean, 1.)); float solid = smoothstep(aa * .8, -aa * .8, d); vec3 c = cement * (.80 + .25 * vn(p * 210.) + .15 * vn(p * 60.)) * (.72 + .28 * smoothstep(.0, -.005, d));
  float word = texture(label, vec2(p.x + .5, .5 - p.y / 1.2)).r * (.95 + .05 * vn(p * 120.)); vec3 paint = isDark > .5 ? cInk * .95 : mix(cInk, cA, .10) * .7; c = mix(c, paint, solid > .5 ? word : step(.001, word)); solid = max(solid, word);
  // Thick glass gathers light in the hollows of its pattern: brighter and darker streaks, a pale lower rim, a dark upper one.
  if (solid < .004) { solid = 0.; float w = dot(gr, vec2(.45, -.9)) * V1.x * (V0.w > 2.5 ? .12 : 1.) * smoothstep(.02, .036, d); c = vec3(clamp(1. + w * 1.15 + pow(max(0., w), 3.) * 6. - z.y / b.y * .16 + g.y * rim * .55 + inner * .30 - exp(-pow((d - .024) / .003, 2.)) * .28, .25, 1.95)); }
  // A veil behind the letters keeps the light of the page from eating them.
  if (solid <= 0.) { float veil = textureLod(label, vec2(p.x + .5, .5 - p.y / 1.2), 5.).r; c *= isDark > .5 ? 1. - .75 * min(1., veil * 1.5) : 1. + .8 * min(1., veil * 1.5); }
${pane}  o0 = vec4(bent, n.xy); o1 = vec4(enc(c), 0.); o2 = vec4(clamp(rim * .75 + inner * .55, 0., 1.), solid, rim_(sd), lay(mix(-.009 * smoothstep(.012, 0., d), DP.x, smoothstep(aa, -aa, d)) * (1. - word) * smoothstep(.002, .010, -sd)));
}`;
const glass = {
  deep: [-0.012, 0, 0.09, 0.33],
  keep: 'Ncw',
  hold: true,
  bake: /* @__PURE__ */ blocks(),
  light:
    light +
    `vec2 SH(vec2 t){ return textureLod(g2, t, 0.).zw; }
float bend(vec2 p){ return 0.; }
vec3 wall(vec2 p, float z, vec2 n){ vec3 cement = mix(vec3(.60,.59,.56), vec3(.085,.085,.09), V1.w); return cement * (.62 + .5 * vn(vec2(p.x + p.y, z) * 150.)) * (.26 + .85 * lit(vec3(n, .25))) * mix(1., .6, z / DP.z); }
// The block at this point: the place inside it and its half size.
void block(vec2 p, out vec2 z, out vec2 b){
  const vec2 F = vec2(.487, .587); vec2 s = 2. * F / V0.xy, q = p + F; float row = clamp(floor(q.y / s.y), 0., V0.y - 1.), off = V0.z * mod(row, 2.) * .5, k = clamp(floor(q.x / s.x + off), 0., V0.x - 1. + ceil(off)), l = max(k - off, 0.), r = min(k + 1. - off, V0.x);
  b = vec2((r - l) * .5 * s.x, s.y * .5); z = p - vec2((l + r) * .5 * s.x, (row + .5) * s.y) + F; }
vec3 behind(vec2 p, float l){ return pow(textureLod(g3, clamp(vec2(p.x + .5, .5 - p.y / 1.2), .01, .99), l).rgb, vec3(2.2)); }
void main(){
  if (!hit()) return; vec4 m = at(g2); vec2 p = P; vec4 a = at(g0); vec3 s = dec(at(g1).rgb);
  vec3 n = up(a.zw); vec2 q = p + a.xy + S * .30;
  // Through the block to its far side: a slanting ray meets the wall between two blocks first.
  vec2 z, b; block(p, z, b); vec2 z1 = z + (S + a.xy * .8) * .075; float inner_ = smoothstep(-.002, .010, bx(z1, b - .008, .014)); float dif = clamp(dot(normalize(tilt() * n), normalize(vec3(-.45, .85, .8))), 0., 1.);
  vec3 near = behind(q, 1.7), far = behind(p * .8 + a.xy * .3 + S * .12, 5.2); vec3 c = mix(near, far, .25 + .45 * m.x) * V1.z; c *= mix(vec3(1.), vec3(.62,.93,.80), V1.y * (.35 + .65 * m.x)); c *= 1. - .30 * m.x; c *= mix(vec3(1.), vec3(.34,.50,.44), inner_); c += far * V1.z * .10; if (m.y <= 0.) c *= s.r;
  c += env(bounce(p, n), .03) * (.050 + .9 * fres(p, n)); s = s * (.42 + .74 * dif) + env(bounce(p, n), .3) * .012;
  done(mix(c, s * shade(), m.y));
}`,
};
// Computer screen in its case. V0: strength of the rows, glow, bulge, wear. V1: colour of the light (0 green, 1 amber, 2 white, 3 site), case (0 bone, 1 grey, 2 black, 3 site).
// label: red lines, green second colour, blue dim areas. field: the name on the case.
const screen = {
  deep: [-0.045, 0.007, 0.1, 0.33],
  keep: 'ncw',
  bake:
    bake +
    `${three}const vec2 C = vec2(0., .062), Z = vec2(.395, .425);
vec3 lively(vec3 c){ float m = max(c.r, max(c.g, c.b)); return mix(c / max(m, .02), vec3(1.), .06); }
void main(){
  vec2 p = uv; float aa = fwidth(p.x), sd = stamp(p), cover = smoothstep(aa, -aa, sd);
  vec3 body = V1.y < .5 ? vec3(.56,.53,.45) : V1.y < 1.5 ? vec3(.26,.275,.28) : V1.y < 2.5 ? vec3(.035,.036,.038) : mix(cB, vec3(.4), .45);
  if (sd > aa * 3.) { o0 = o1 = vec4(0.); o2 = vec4(0., 0., rim_(sd), lay(0.)); return; }
  vec3 phos = V1.x < .5 ? vec3(.13, 1., .34) : V1.x < 1.5 ? vec3(1., .47, .05) : V1.x < 2.5 ? vec3(.62, .86, 1.) : lively(cA), other = V1.x > 2.5 ? lively(cB) : lively(cA); if (V1.x < 2.5 && max(cA.r, max(cA.g, cA.b)) - min(cA.r, min(cA.g, cA.b)) < .06) other = V1.x < .5 ? vec3(1., .55, .10) : vec3(.4, 1., .6);
  float win = box(p - C, Z, .055); vec2 e = vec2(.0016, 0.), q = (p - C) / Z; vec3 n, c; float kind = 0., hh = 0.;
  if (win < 0.) {
    vec2 w = q * (1. + V0.z * .030 * (q.yx * q.yx)) * 1.0; vec2 s = vec2(w.x * .5 + .5, .5 - w.y * .5); float on = step(max(abs(w.x), abs(w.y)), 1.);
    vec3 t = texture(label, s).rgb * on, t2 = textureLod(label, s, 2.6).rgb * on, t4 = textureLod(label, s, 4.4).rgb, t6 = textureLod(label, s, 6.5).rgb;
    float rows = w.y * 118., fade = clamp(1.6 - fwidth(rows) * 2.4, 0., 1.), scan = 1. - V0.x * fade * (.5 - .5 * cos(rows * 6.2832)) * .85; float tri = 1. + .10 * V0.x * clamp(1.5 - fwidth(w.x * 300.) * 2., 0., 1.) * sin(w.x * 300. * 6.2832);
    c = phos * ((t.r * 1.05 + t2.r * .25) * scan * tri + t.b * .10 * scan + V0.y * (t4.r * .26 + t6.r * .34 + t6.g * .08)) + other * ((t.g * 1.25 + t2.g * .3) * scan * tri + V0.y * (t4.g * .42 + t6.g * .25)); c += phos * .012 + .004; c *= 1. - .32 * smoothstep(.55, 1.9, dot(q, q)); c *= .94 + .12 * vn(p * vec2(3., 260.)); c *= smoothstep(0., -.014, win) * .9 + .1;
    n = normalize(vec3(q * .30 * V0.z, 1.)); kind = .334; hh = DP.x + .012 * V0.z * max(0., 1. - .5 * dot(q, q));
  } else {
    vec2 gw = vec2(box(p - C + e.xy, Z, .055) - box(p - C - e.xy, Z, .055), box(p - C + e.yx, Z, .055) - box(p - C - e.yx, Z, .055)) / .0032, gs = vec2(stamp(p + e.xy) - stamp(p - e.xy), stamp(p + e.yx) - stamp(p - e.yx)) / .0032;
    float slope = smoothstep(.034, .030, win), lip = exp(-pow((win - .033) / .0035, 2.)); vec2 lean = -gw * slope * .75 + gw * lip * .3 + gs * smoothstep(-.022, 0., sd) * .8 + (vec2(vn(p * 260.), vn(p * 260. + 9.)) - .5) * .16;
    hh = DP.x * smoothstep(.034, 0., win); c = body * (.94 + .10 * vn(p * 5. + seed)); c *= mix(1., .52, slope) * (1. - .45 * smoothstep(.012, 0., win));
    // Light of the screen on the slope around it.
    vec2 near = clamp(q, -.97, .97); vec3 spill = textureLod(label, vec2(near.x * .5 + .5, .5 - near.y * .5), 5.).rgb; c += (phos * (spill.r + .05) + other * spill.g) * slope * .22 * smoothstep(.034, 0., win);
    // Under the screen: the name, three lamps in the colours of the site, slots for air.
    float word = texture(field, vec2(p.x + .5, .5 - p.y / 1.2)).r; c = mix(c, V1.y > .5 ? vec3(.62,.61,.57) : vec3(.045,.042,.040), word * .9);
    vec2 v = p - vec2(.285, -.484); for (int i = 0; i < 3; i++) { vec2 o = v - vec2(float(i) * .048 - .010, 0.); float h = box(o, vec2(.0165, .0105), .003); vec3 lamp = i == 0 ? cA : i == 1 ? cB : cC; c = mix(c, body * .18, smoothstep(.0045 + aa, .0045, h)); if (h < 0.) { c = lamp * (.55 + .75 * smoothstep(.014, 0., length(o))) + .02; lean = o * 18.; hh = .007 * smoothstep(0., -.003, h); } }
    float slot = box(p - vec2(0., -.545), vec2(.42, .013), .002); if (slot < 0. ) { float f = abs(fract(p.x / .0155) - .5) * 2.; float in_ = smoothstep(.35, .5, f); c *= mix(1., .16, in_); hh = -.016 * in_; lean.x += (fract(p.x / .0155) - .5) * .5 * (1. - in_); }
    // Years of hands: rubbed edges, scratches, dirt in the corners.
    float rub = V0.w * smoothstep(-.020, -.002, sd) * smoothstep(.45, .75, vn(p * 24.) * .6 + vn(p * 90.) * .4), dirt = V0.w * smoothstep(.35, .9, vn(p * 6. + 3.)) * .28, sc = V0.w * step(.988, vn(vec2(p.x * 9. + p.y * 260., p.y * 7.))) * .25; c = mix(c, vec3(.30,.29,.28), rub * .7); c *= 1. - dirt; c += sc * .12;
    n = normalize(vec3(lean, 1.));
  }
  o0 = vec4(n.xy, 0., 0.); o1 = vec4(enc(c), kind); o2 = vec4(0., 0., rim_(sd), lay(hh));
}`,
  light:
    light +
    `vec2 SH(vec2 t){ return textureLod(g2, t, 0.).zw; }
float bend(vec2 p){ return 0.; }
vec3 wall(vec2 p, float z, vec2 n){ vec3 body = V1.y < .5 ? vec3(.56,.53,.45) : V1.y < 1.5 ? vec3(.26,.275,.28) : V1.y < 2.5 ? vec3(.035,.036,.038) : mix(cB, vec3(.4), .45); float k = z / DP.z, seam = smoothstep(.05, .02, abs(k - .55)); return body * (.26 + .80 * lit(vec3(n, .2))) * (1. - .7 * seam) * mix(1., .6, k) * (.94 + .12 * vn(vec2(p.x + p.y, z) * 240.)); }
void main(){
  if (!hit()) return; vec2 p = P; vec4 b = vec4(at(g1).rgb, exact(g1, 0.).w); vec3 c = dec(b.rgb); vec3 n = up(at(g0).xy);
  if (b.w > .2) c += env(bounce(p, n), .06) * (.022 + .75 * fres(p, n)); else { c *= .34 + .80 * clamp(dot(normalize(tilt() * n), normalize(vec3(-.45, .85, .8))), 0., 1.); c += env(bounce(p, n), .42) * .022; c *= shade(); }
  done(c);
}`,
};
// Gum insert. V0: turn of the car, height of the camera, colour of the sign (0 yellow, 1 red, 2 site), folds. V1: car (0 coupe, 1 sedan, 2 jeep), printing dots.
// R: planes of the body (9) and of the cabin (4). M: 0 half width, belt, half width of the roof line, height of the roof; 1 wheels: front, rear, radius; 2 corners of the cabin; 3 nose, bonnet, bumper, foot of the windscreen.
const insert = {
  deep: [0, 0.001, 0.004, 0.3],
  keep: 'ncw',
  photo:
    bake +
    `out vec4 o0;
float smax(float a, float b, float k){ float h = max(k - abs(a - b), 0.) / k; return max(a, b) + h * h * k * .25; }
float smin(float a, float b, float k){ return -smax(-a, -b, k); }
vec2 parts; // body, cabin
float hull(vec3 q){
  float d = -9., c = -9.; for (int i = 0; i < 9; i++) d = smax(d, dot(q.zy, R[i].xy) - R[i].z, .07); for (int i = 9; i < 13; i++) c = smax(c, dot(q.zy, R[i].xy) - R[i].z, .09);
  float w = M[0].x, b = M[0].y; d = smax(d, .972 * (q.x - w) + .235 * (q.y - b), .07); d = smax(d, .990 * (q.x - w) - .14 * (q.y - b), .05); d = smax(d, .34 * (q.x - w) + .94 * (q.z - M[3].x + .17), .16); d = smax(d, .34 * (q.x - w) - .94 * (q.z + M[3].x - .10), .14);
  c = smax(c, .93 * (q.x - M[0].z) + .367 * (q.y - M[3].w), .07); parts = vec2(d, c); return smin(d, c, .035);
}
float wheelAt(vec3 q){ vec2 a = vec2(q.z - (q.z > 0. ? M[1].x : M[1].y), q.y - M[1].z); return length(a); }
// Distance to the car and what is there: 1 paint, 2 tyre, 3 black plastic.
vec2 car(vec3 p){
  vec3 q = vec3(abs(p.x), p.yz); float r = wheelAt(q), rw = M[1].z, d = hull(q); d = smax(d, -max(r - rw * 1.12, M[0].x - .42 - q.x), .02);
  vec2 res = vec2(d, 1.); vec2 t = vec2(r - rw, abs(q.x - M[0].x + .135) - .105); float w = length(max(t + .03, 0.)) + min(max(t.x, t.y) + .03, 0.) - .03; w = max(w, -max(r - rw * .66, M[0].x - .055 - q.x)); if (w < res.x) res = vec2(w, 2.);
  vec3 m = q - vec3(M[0].x + .045, M[3].w + .10, M[2].x - .30); float mi = length(max(abs(m) - vec3(.075, .045, .035), 0.)) - .022; if (mi < res.x) res = vec2(mi, V1.x < .5 ? 1. : 3.);
  if (V1.x < .5) { vec3 s = q - vec3(0., 1.13, -2.02); float wi = length(max(abs(s) - vec3(.86, .012, .15), 0.)) - .012, st = length(max(abs(q - vec3(.70, 1.0, -2.0)) - vec3(.012, .12, .09), 0.)) - .008; wi = min(wi, st); if (wi < res.x) res = vec2(wi, 1.); }
  if (V1.x > 1.5) { vec3 s = q - vec3(0., .60, 2.03); float bu = length(max(abs(s) - vec3(.80, .075, .05), 0.)) - .02; if (bu < res.x) res = vec2(bu, 3.); }
  return res;
}
vec3 sun; 
vec3 around(vec3 r){ // what the paint mirrors: open sky, a pale horizon, dark trees, the ground
  vec3 s = mix(vec3(.88,.92,.95), vec3(.20,.40,.72), smoothstep(.0, .65, r.y)); float t = .07 + .05 * vn(vec2(atan(r.x, r.z) * 6., 1.)); s = mix(vec3(.10,.13,.09), s, smoothstep(t - .02, t + .03, r.y)); return mix(vec3(.36,.35,.33), s, smoothstep(-.03, .02, r.y)); }
vec3 skin(vec3 p, vec3 n, vec3 v, float id, float lit){
  vec3 q = vec3(abs(p.x), p.yz), r = reflect(v, n); hull(q); float f = pow(1. - max(0., dot(n, -v)), 5.), gloss = .05, dif = max(0., dot(n, sun)) * lit, sky = .5 + .5 * n.y; vec3 c = cA; float lamp = 0.;
  if (id > 1.5 && id < 2.5) { float w = wheelAt(q) / M[1].z; c = vec3(.020); gloss = .012; vec2 a = vec2(q.z - (q.z > 0. ? M[1].x : M[1].y), q.y - M[1].z); float an = atan(a.y, a.x); if (w < .70) { float sp = V1.x < .5 ? smoothstep(-.25, .1, cos(an * 5.)) : V1.x < 1.5 ? smoothstep(-.7, -.3, cos(an * 12.)) : smoothstep(-.2, .2, cos(an * 6.)); c = mix(vec3(.03), vec3(.60,.61,.63), max(max(sp * step(.14, w), smoothstep(.60, .64, w)), step(w, .16))); gloss = .16; } }
  else if (id > 2.5) { c = vec3(.028); gloss = .03; }
  else {
    bool cab = parts.y < parts.x; float line = 0.; vec3 black = vec3(.018);
    if (cab) {
      float front = dot(q.zy, R[9].xy) - R[9].z, roof = dot(q.zy, R[10].xy) - R[10].z, back = dot(q.zy, R[11].xy) - R[11].z, side = .93 * (q.x - M[0].z) + .367 * (q.y - M[3].w), most = max(max(front, roof), max(back, side)); float low = q.y - M[3].w;
      bool glass_ = false; if (front > most - .012) glass_ = side < -.062 && roof < -.05 && low > .045; else if (back > most - .012) { glass_ = side < -.075 && roof < -.05 && low > .10; if (V1.x < .5 && glass_ && fract(q.z * 7.) < .42) { c = black; glass_ = false; } } else if (side > most - .012) { float mid = V1.x < .5 ? -.62 : -.28; glass_ = front < -.075 && roof < -.042 && back < (V1.x < .5 ? -.25 : -.10) && low > .055 && abs(q.z - mid) > .028; if (V1.x > 1.5) glass_ = glass_ && abs(q.z + 1.05) > .035; }
      if (glass_) { c = vec3(.020,.026,.030); gloss = .10; }
    } else {
      float nose = smoothstep(M[3].x - .34, M[3].x - .24, q.z), h0 = M[3].z, h1_ = M[3].y;
      // Seams of the bonnet and the doors, a dark sill, a rubber strip along the side.
      if (q.x > M[0].x - .14) { float dz = min(abs(q.z - M[2].x + .22), abs(q.z - (V1.x < .5 ? -.66 : -.30))); if (V1.x > .5) dz = min(dz, abs(q.z + 1.12)); line = smoothstep(.011, .004, dz) * step(.30, q.y); float strip = abs(q.y - M[0].y + .04); c = mix(c, black, V1.x > .5 ? smoothstep(.034, .028, strip) * step(abs(q.z), 1.98) : 0.); if (q.y < h0 - (V1.x > 1.5 ? .10 : .10)) c = black;
        if (V1.x < .5 && q.z < -.30 && q.z > -1.0 && q.y > .36 && q.y < .74 + q.z * .06) { float s = fract(q.y * 15.); c = s < .45 ? black : c * .8; } }
      else if (n.y > .7 && q.z > M[2].x) line = smoothstep(.011, .004, abs(q.x - M[0].x + .20 + (q.z - .9) * .05)) + smoothstep(.011, .004, abs(q.z - M[3].x + .20)) * step(q.x, M[0].x - .2);
      if (nose > .5 && n.z > .25) {
        float k = V1.x < .5 ? 0. : V1.x < 1.5 ? 1. : 2.; float y0 = k < .5 ? .335 : k < 1.5 ? .605 : .86, hh = k < .5 ? .050 : k < 1.5 ? .072 : .105; vec2 g = vec2(q.x, q.y - y0);
        if (k < .5) { if (abs(g.y) < hh && q.x < .84) { if (q.x > .52) { c = q.x > .74 ? vec3(.85,.34,.03) : vec3(.80,.82,.84) * (.72 + .28 * step(.3, fract(q.x * 24.))); gloss = .2; lamp = .30; } else { c = black; } } if (abs(q.y - .475) < .008) c = black; }
        else if (k < 1.5) { if (abs(g.y) < hh && q.x < .80) { if (q.x > .44) { c = q.x > .71 ? vec3(.85,.34,.03) : vec3(.82,.84,.86) * (.72 + .28 * step(.3, fract(q.x * 24.))); gloss = .2; lamp = .30; } else c = mix(black, vec3(.45), step(.62, fract(q.y * 28.))); } if (abs(q.y - .43) < .075) { c = vec3(.03); gloss = .03; } }
        else { float ro = length(vec2(q.x - .60, g.y)); if (ro < .125) { c = ro > .108 ? vec3(.5) : vec3(.84,.86,.88) * (.72 + .28 * step(.3, fract(q.x * 24.))); gloss = .2; lamp = .30; } else if (q.x < .43 && abs(g.y) < .12) c = fract(q.x * 9.3 + .5) < .5 ? black : c; }
        if (q.x < .25 && abs(q.y - (k < .5 ? .335 : k < 1.5 ? .43 : .60)) < .052) { c = vec3(.80,.80,.76); gloss = .03; }
      }
      if (n.z < -.6 && q.z < -M[3].x + .4) { if (abs(q.y - .74) < .07 && q.x < .84) c = q.x > .40 ? vec3(.50,.02,.015) : black; }
      c = mix(c, black, line * .9);
    }
  }
  float ao = clamp(.42 + .75 * q.y, .35, 1.); vec3 col = c * (vec3(1.75,1.66,1.5) * dif + vec3(.42,.52,.66) * sky * ao + vec3(.20,.19,.17) * (1. - sky)); col += around(r) * (gloss + (1. - gloss) * f * .85) * ao; col += vec3(3.) * pow(max(0., dot(r, sun)), id > 1.5 ? 20. : 260.) * lit * step(.04, gloss); return col + lamp * c;
}
float shade_(vec3 o, vec3 d, float t, float far){ float s = 1.; for (int i = 0; i < 18; i++) { float h = car(o + d * t).x; s = min(s, 9. * h / t); t += clamp(h, .05, .5); if (s < .01 || t > far) break; } return smoothstep(0., 1., s); }
// The photograph: q from -1 to 1 across the sheet.
vec3 photo(vec2 q, float tall){
  float a = V0.x, el = mix(.10, .42, V0.y), D = 11.5; vec3 at_ = vec3(0., .58, 0.), dir = vec3(sin(a) * cos(el), sin(el), cos(a) * cos(el)), o = at_ + dir * D, z = -dir, x = normalize(cross(z, vec3(0., 1., 0.))), y = cross(x, z); float steep = V0.y * (1. - smoothstep(.2, .85, abs(sin(a)))), zoom = (1. - .14 * steep) * mix(5.5, 4.55, smoothstep(.25, .85, abs(sin(a)))) * (V1.x > 1.5 ? .94 : 1.); 
  vec3 v = normalize(z * zoom * 1.0 + x * q.x + y * (q.y + mix(.10, -.02, steep))); sun = normalize(x * -.55 + vec3(0., 1.05, 0.) - z * .55);
  // Behind: a field and a line of trees out of focus, a light blue sky.
  vec3 c;
  float hy = q.y - tall * .20 - .06 * fract(seed * .37); vec3 skyc = mix(vec3(.80,.88,.93), vec3(.27,.50,.78), smoothstep(0., tall * .85, hy)); skyc = mix(skyc, vec3(.95), .55 * smoothstep(.50, .75, vn(q * vec2(1.5, 4.) + seed) * .7 + vn(q * vec2(4., 9.)) * .3) * smoothstep(0., .3, hy));
  float tr = .05 + .13 * vn(vec2(q.x * 2.2 + seed, 2.)) + .05 * vn(vec2(q.x * 8. + seed, 5.)); vec3 trees = mix(vec3(.075,.12,.055), vec3(.21,.27,.13), vn(q * vec2(7., 9.) + seed)); c = mix(trees, skyc, smoothstep(tr - .035, tr + .035, hy)); vec3 grass = mix(vec3(.26,.31,.13), vec3(.40,.41,.20), vn(q * vec2(3., 30.))); c = mix(grass, c, smoothstep(-.012, .012, hy));
  // The car stands in a box; rays that miss it are done.
  vec3 lo = vec3(-1.15, 0., -2.4), hi = vec3(1.15, 1.95, 2.4), t1 = (lo - o) / v, t2 = (hi - o) / v, mn = min(t1, t2), mx = max(t1, t2); float s = max(mn.x, max(mn.y, mn.z)), far = min(mx.x, min(mx.y, mx.z)); vec2 h = vec2(0.); bool hit = false; if (s < far) for (int i = 0; i < 64; i++) { h = car(o + v * s); if (h.x < .0025) { hit = true; break; } s += h.x * .95; if (s > far) break; }
  bool road = !hit && hy < -.05 && v.y < 0.; if (!hit && !road) return c;
  vec3 p = o + v * (hit ? s : o.y / -v.y), n = vec3(0.); if (hit) { for (int i = 0; i < 4; i++) { vec3 e = .5773 * (2. * vec3(float(((i + 3) >> 1) & 1), float((i >> 1) & 1), float(i & 1)) - 1.); n += e * car(p + e * .0025).x; } n = normalize(n); }
  // One search towards the sun for both, and only where the car can be in the way.
  vec3 from = hit ? p + n * .02 : p + vec3(0., .01, 0.); t1 = (lo - .25 - from) / sun; t2 = (hi + .25 - from) / sun; mn = min(t1, t2); mx = max(t1, t2); float near = max(mn.x, max(mn.y, mn.z)), out_ = min(mx.x, min(mx.y, mx.z)), sh = near < out_ && out_ > 0. ? shade_(from, sun, max(near, .03), out_) : 1.;
  if (hit) return skin(p, n, v, h.y, sh);
  vec3 g = p, r = vec3(.50,.49,.47) * (.90 + .13 * vn(g.xz * 1.3) + .10 * vn(g.xz * 14.)), e = max(vec3(abs(g.x) - .80, 0., abs(g.z) - 1.95), 0.); r *= (vec3(1.30,1.24,1.14) * sh + vec3(.28,.34,.42) * mix(.16, 1., smoothstep(-.05, .75, length(e)))) / 1.38; return mix(c, r, smoothstep(-.05, -.075, hy));
}
void main(){ vec2 Z = vec2(edge > 9.5 ? .438 : .5, .6) - .022; float tall = Z.y / Z.x; o0 = vec4(enc(clamp(photo(uv / vec2(.63, .75) * vec2(1., tall), tall), 0., 1.6)), 1.); }`,
  bake:
    bake +
    `${three}float dot_(vec2 p, float a, float k, float v){ vec2 q = mat2(cos(a), -sin(a), sin(a), cos(a)) * p * k; vec2 f = fract(q) - .5; float w = fwidth(q.x) + .02, r = sqrt(clamp(v, 0., 1.) / 3.1416) * 1.13; return smoothstep(r + w, r - w, length(f)); }
void main(){
  vec2 p = uv; float aa = fwidth(p.x), sd = stamp(p), cover = smoothstep(aa, -aa, sd);
  if (sd > aa * 3.) { o0 = o1 = vec4(0.); o2 = vec4(0., 0., rim_(sd), 0.); return; }
  vec2 Z = vec2(edge > 9.5 ? .438 : .5, .6) - .022; vec3 paper = vec3(.90,.895,.875) * (.985 + .03 * vn(p * 200.)), c = vec3(0.); float win = box(p, Z, .002), in_ = smoothstep(aa, -aa, win);
  if (win < aa) { c = textureLod(grid, p / Z * .5 + .5, 0.).rgb; c = c * c * 2.; }
  // Cheap colour printing: strong contrast, inks a little out of register, dots that show up close.
  c = c / (1. + max(vec3(0.), c - .75) * .8); float g = dot(c, vec3(.3,.58,.12)); c = mix(vec3(g), c, 1.18); c = pow(clamp(c, 0., 1.), vec3(1.08)) * 1.06 + .006; c = clamp(c, 0., 1.);
  float K = 118., seen = clamp(1.5 - fwidth(p.x * K) * 2.2, 0., 1.) * V1.y; if (seen > 0.) { vec3 want = 1. - sqrt(c); vec3 ink = vec3(dot_(p, .26, K, want.r), dot_(p, 1.31, K, want.g), dot_(p, 0., K, want.b)); vec3 pr = mix(vec3(1.), vec3(.06,.48,.80), ink.r) * mix(vec3(1.), vec3(.86,.05,.32), ink.g) * mix(vec3(1.), vec3(.98,.86,.04), ink.b); c = mix(c, c * .55 + pr * .50 * (.4 + c), seen * .55); }
  vec2 luv = vec2(p.x + .5, .5 - p.y / 1.2); vec3 t = texture(label, luv).rgb; vec3 sign_ = V0.z < .5 ? vec3(1.,.70,.015) : V0.z < 1.5 ? vec3(.80,.035,.025) : max(cA, vec3(.05)); vec3 rim = V0.z > .5 && dot(sign_, vec3(.3,.6,.1)) < .35 ? vec3(.93) : vec3(.022);
  c = mix(c, rim, max(t.g, t.r)); c = mix(c, sign_, t.r); float glow = textureLod(label, luv, 4.).b; c = mix(c, vec3(.88), glow * .30 * (1. - t.r)); c = mix(c, vec3(.016), t.b); c = mix(paper, c * vec3(1.,.995,.97), in_);
  // Folded in three around the gum: worn ink on the creases, the sheet never lies flat again.
  float f = V0.w, y1 = p.y - .2 + (vn(vec2(p.x * 20., 1.)) - .5) * .003, y2 = p.y + .2 + (vn(vec2(p.x * 20., 5.)) - .5) * .003, near = min(abs(y1), abs(y2)); float worn = smoothstep(.0048, .0008, near) * smoothstep(.28, .62, vn(p * vec2(60., 160.)) * .6 + vn(p * vec2(17., 5.)) * .5) * smoothstep(0., .25, f); c = mix(c, paper, worn * .85 * min(1., f * 1.5)); c *= 1. - .16 * f * smoothstep(.012, .0, near);
  float wr = vn(p * vec2(5., 9.) + seed); vec2 lean = vec2((vn(p * 4. + seed) - .5) * .20 + p.x * .10, (p.y > .2 ? .10 : p.y < -.2 ? -.13 : 0.) * f + (vn(p * 3.4 + 20.) - .5) * .16 + (y1 * exp(-pow(y1 / .010, 2.)) + y2 * exp(-pow(y2 / .010, 2.))) * 46. * f) + (vec2(vn(p * 34.), vn(p * 34. + 8.)) - .5) * .03 * f;
  o0 = vec4(normalize(vec3(lean, 1.)).xy, 0., 0.); o1 = vec4(enc(c), 0.); o2 = vec4(in_ * (1. - worn), 0., rim_(sd), 0.);
}`,
  light:
    light +
    `vec2 SH(vec2 t){ return textureLod(g2, t, 0.).zw; }
float bend(vec2 p){ return .010 - .05 * p.x * p.x - V0.w * (.10 * max(p.y - .2, 0.) + .13 * max(-.2 - p.y, 0.)) + .02 * (vn(p * 3. + seed) - .5); } // folded in three, the outer thirds never lie flat again
vec3 wall(vec2 p, float z, vec2 n){ return vec3(.72,.71,.68) * (.42 + .5 * lit(vec3(n, .4))); }
void main(){
  if (!hit()) return; vec4 m = at(g2); vec2 p = P; vec3 c = dec(at(g1).rgb), n = up(at(g0).xy); float d = clamp(dot(normalize(tilt() * n), normalize(vec3(-.45, .75, .95))), 0., 1.);
  c *= .42 + .72 * d; c += env(bounce(p, n), .22) * (mix(.010, .018, m.x) + .35 * fres(p, n)); done(c);
}`,
};
// Circuit board. V0: varnish (0 of the site, 1 green, 2 black, 3 blue), metal (0 gold, 1 silver), brightness of the lamps.
// field: tracks, grid: red print, green bare metal, blue height, label: colours of the parts, R: lamps.
const board = {
  deep: [0, 0.046, 0.046, 0.36],
  keep: 'ncw',
  bake:
    bake +
    `${three}void main(){
  vec2 p = uv; float aa = fwidth(p.x), sd = stamp(p), cover = smoothstep(aa, -aa, sd);
  vec3 au = V0.y < .5 ? vec3(1.,.74,.33) : vec3(.84,.86,.90), bare = vec3(.42,.38,.20); bool own = edge > 5.5 && edge < 6.5; vec2 hq = abs(p) - vec2(.452, .552); float hole = own ? length(hq) - .0165 : 9.;
  if (sd > aa * 3.) { o0 = o1 = vec4(0.); o2 = vec4(0., 0., rim_(sd), 0.); return; }
  vec2 fuv = vec2(p.x + .5, .5 - p.y / 1.2), e = vec2(max(.0009, aa * .6), 0.); vec3 mk = texture(grid, fuv).rgb; float tr = texture(field, fuv).r;
  vec3 gx = texture(grid, fuv + e).rgb - texture(grid, fuv - e).rgb, gy = texture(grid, fuv - e.yx * .833).rgb - texture(grid, fuv + e.yx * .833).rgb; vec2 gt = vec2(texture(field, fuv + e).r - texture(field, fuv - e).r, texture(field, fuv - e.yx * .833).r - texture(field, fuv + e.yx * .833).r);
  float solid = smoothstep(.04, .16, mk.b), metal = smoothstep(.35, .65, mk.g), print = mk.r * (1. - solid);
  // Varnish: never so light that the white print is lost on it.
  vec3 varnish = V0.x < .5 ? (isDark > .5 ? mix(cPaper, cA, .16) : mix(cInk, cA, .55) * .75) : V0.x < 1.5 ? vec3(.010,.115,.050) : V0.x < 2.5 ? vec3(.012,.013,.016) : vec3(.010,.045,.200); varnish += .006; varnish *= min(1., .12 / max(1e-3, dot(varnish, vec3(.25,.65,.1))));
  vec3 c = mix(varnish, varnish * 2.1 + vec3(.075,.055,.02), tr * (1. - metal)); c = mix(c, vec3(.86,.87,.84) * (.94 + .06 * vn(p * 260.)), print); c = mix(c, pow(texture(label, fuv).rgb, vec3(2.2)), solid);
  vec2 n = -gt * .55 * (1. - solid) - vec2(gx.r, gy.r) * .25 * (1. - solid) - vec2(gx.b, gy.b) * 1.5 + (vec2(vn(p * 150.), vn(p * 150. + 5.)) - .5) * .016 * (1. - solid) + solid * (vec2(vn(p * 420.), vn(p * 420. + 9.)) - .5) * .06; float sort = solid > .5 ? .667 : 0.;
  if (metal > .5) { bool lid = solid > .5; c = lid ? vec3(.80,.81,.84) : au; n = -vec2(gx.g, gy.g) * 1.1 - vec2(gx.b, gy.b) * 1.4 + (lid ? (vec2(vn(p * vec2(60., 700.)), vn(p * vec2(700., 60.))) - .5) * .07 : (vec2(vn(p * 220.), vn(p * 220. + 3.)) - .5) * .12); sort = .334; }
  // The cut edge: the varnish ends a little before it and shows the glass cloth. The holes for the screws have a ring of metal.
  float rim = -(own ? box(p, vec2(.5, .6), .03) : sd); if (rim < .0065) { c = bare * (.85 + .3 * vn(p * vec2(300., 300.))); n = vec2(0.); sort = 1.; if (rim < .003) n = vec2(stamp(p + e.xy) - stamp(p - e.xy), stamp(p + e.yx) - stamp(p - e.yx)) / (2. * e.x) * .5; }
  if (hole < .0150) { c = au; vec2 d = normalize(hq * sign(p) + 1e-5); n = d * (smoothstep(.0045, 0., hole) * -.7 + smoothstep(.0105, .015, hole) * .4) + (vec2(vn(p * 220.), vn(p * 220. + 3.)) - .5) * .10; sort = .334; }
  // Light of the lamps on the board: two colours, each in a channel of its own.
  vec2 glow = vec2(0.); for (int i = 0; i < N; i++) { float r = length(p - R[i].xy), g = .50 * exp(-r * r * 900.) + .15 * exp(-r * 13.) + .85 * smoothstep(.013, .005, r); if (i == 0) glow.x += g; else glow.y += g; }
  glow = sqrt(min(glow * V0.z * .45, 1.)) + (h1(p * 700.) - .5) / 255.;
  o0 = vec4(normalize(vec3(n, 1.)).xy, 0., 0.); o1 = vec4(enc(c), sort); o2 = vec4(glow, rim_(sd), lay(mk.b * .055));
}`,
  light:
    light +
    `vec2 SH(vec2 t){ return textureLod(g2, t, 0.).zw; }
float bend(vec2 p){ return 0.; }
// Pressed layers of glass cloth; inside the holes for the screws the metal goes through.
vec3 wall(vec2 p, float z, vec2 n){
  if (bx(p, vec2(.48, .58), 0.) < 0.) { vec3 au = V0.y < .5 ? vec3(1.,.74,.33) : vec3(.84,.86,.90); return au * (env(bounce(p, vec3(n, .15)), .25) * .75 + .12) * mix(1., .45, z / DP.z); }
  vec3 bare = vec3(.42,.38,.20); return bare * (.78 + .22 * sin(z * 1100.)) * (.85 + .3 * vn(vec2(p.x + p.y, z * 5.) * 200.)) * (.28 + .85 * lit(vec3(n, .2))); }
void main(){
  if (!hit()) return; vec4 m = at(g2); vec2 p = P; vec4 b = vec4(at(g1).rgb, exact(g1, 0.).w); vec3 c = dec(b.rgb), n = up(at(g0).xy); float d = clamp(dot(normalize(tilt() * n), normalize(vec3(-.45, .85, .8))), 0., 1.);
  if (b.w < .2) c = c * (.45 + .6 * d) + env(bounce(p, n), .10) * (.05 + .6 * fres(p, n));
  else if (b.w < .5) c *= env(bounce(p, n), .16) * .85 + .10;
  else if (b.w < .8) c = c * (.35 + .75 * d) + env(bounce(p, n), .32) * (.035 + .6 * fres(p, n));
  else c *= .40 + .75 * d;
  c *= shade(); vec2 g = m.xy * m.xy / .45; vec3 la = cA / max(max(cA.r, max(cA.g, cA.b)), .1), lb = cB / max(max(cB.r, max(cB.g, cB.b)), .1); c += la * g.x + lb * g.y + vec3(1.) * smoothstep(.75, 1.2, g.x + g.y);
  done(c);
}`,
};
// The bond, for the front and for the cut sides: whole courses, whole and half bricks, and the outer joints lie just outside the card.
export const masonry = `
vec2 laid(vec2 p, out vec2 id){
  float n = V0.y, rows = floor(1.2 * n * 2.9 + .5); vec2 a = vec2(1.0072, 1.2072), s = a / vec2(n, rows), q = p + a * .5; float r = floor(q.y / s.y);
  q.x += mod(r, 2.) * s.x * .5; id = vec2(floor(q.x / s.x), r); return s * .5 - abs(q - (id + .5) * s); }
// Pebbles in concrete: distance to the nearest one, and which it is.
float gravel(vec2 u, out vec2 who){ vec2 i = floor(u), f = fract(u); float d = 9.; who = i;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 k = vec2(x, y), o = i + k; float r = length(k + .2 + .6 * vec2(h1(o), h1(o + 17.)) - f) - .18 - .30 * h1(o + 5.); if (r < d) { d = r; who = o; } } return d; }
vec3 pebble(vec2 who){ return mix(vec3(.17,.165,.16), vec3(.46,.42,.36), h1(who + 23.)); }
vec3 clay_(vec2 id){ float r1 = h1(id + seed), r2 = h1(id + 31.); return mix(mix(vec3(.30,.088,.052), vec3(.40,.155,.088), r1), vec3(.17,.062,.052), step(.80, r2) * .75); }
`;
// The same wall as a surface: its outline and the height of its face.
export const brickwork = `float fbm(vec2 p){ return vn(p) * .5 + vn(p * 2.1 + 5.) * .3 + vn(p * 4.3 + 11.) * .2; }
// Distance to the edge of the brick, and which brick it is.
float brick(vec2 p, out vec2 id){ vec2 g = laid(p + (vec2(vn(p * 26.), vn(p * 26. + 50.)) - .5) * .0036 * smoothstep(0., .02, min(.5 - abs(p.x), .6 - abs(p.y))), id);
  float c = .009; vec2 k = max(c - g, 0.); return min(min(g.x, g.y), c - length(k)) - .0036; }
// The outline. In brick every brick ends where it was laid, a little further out or in, with worn corners, and the joints stand back.
// Concrete keeps its straight cut, but the edge has crumbled in places.
float cut(vec2 p){
  float d = box(p, vec2(.4935, .5935), .003); if (d < -.05) return d;
  float grit = (vn(p * 95.) - .5) * .0042 + (vn(p * 240.) - .5) * .0026, near = smoothstep(-.05, -.02, d);
  if (V0.x > 1.5) return d + (grit * .8 + .0125 * smoothstep(.60, .80, vn(p * 15. + seed)) * (.45 + .75 * vn(p * 58.)) + .004 * smoothstep(.55, .75, vn(p * 44. + 9.))) * near;
  vec2 id, q = clamp(p, -vec2(.4925, .5925), vec2(.4925, .5925)), g = laid(q, id); float along = abs(p.x) - .5 > abs(p.y) - .6 ? g.y : g.x;
  return d + (grit + (h1(id + 61.) - .5) * .0085 + .0105 * smoothstep(.0105, .0020, along) + .011 * smoothstep(.70, .86, vn(p * 27. + seed))) * near; }
// Height of the bare wall, 0 is its face.
float face_(vec2 p, out float d, out vec2 id){
  if (V0.x > 1.5) { // concrete cast in boards: a seam, the holes of the ties, bubbles of air
    id = vec2(0., step(.02, p.y)); d = abs(p.y - .02) - .0022; vec2 q = vec2(abs(p.x) - .30, abs(p.y - .02) - .29); float tie = length(q) - .019; d = min(d, tie);
    vec2 a = p * 46., i = floor(a), f = fract(a) - .5; float air = h1(i + seed) > .86 ? length(f - (vec2(h1(i + 3.), h1(i + 5.)) - .5) * .6) - .07 - .16 * h1(i + 8.) : 1.;
    return -.0085 * smoothstep(.0015, -.004, d) - .006 * smoothstep(.05, -.12, air) - .0016 * fbm(p * 24.); }
  d = brick(p, id); float chip = smoothstep(.62, .78, vn(p * 38. + id * 3.)) * smoothstep(.014, .0, d);
  return -.0112 * smoothstep(.0045, -.0022, d) - .0026 * h1(id + 2.) * smoothstep(0., .004, d) - .0045 * chip - .0016 * fbm(p * 60.); }
`;
// A piece of a wall with paint on it: field is how much paint there is, grid its colour.
const graffiti = {
  deep: [-0.0125, 0.0015, 0.13, 0.12],
  keep: 'ncw',
  bake:
    bake +
    `${three}${masonry}${brickwork}void main(){
  vec2 p = uv; float aa = fwidth(p.x), sd = cut(p);
  if (sd > aa * 3.) { o0 = o1 = vec4(0.); o2 = vec4(0., 0., rim_(sd), lay(0.)); return; }
  float d, d2; vec2 id, i2, e = vec2(.0013, 0.); float h = face_(p, d, id); vec2 g = vec2(face_(p + e.xy, d2, i2) - face_(p - e.xy, d2, i2), face_(p + e.yx, d2, i2) - face_(p - e.yx, d2, i2)) / .0026;
  float fine_ = vn(p * 420.) * .55 + h1(floor(p * 760.)) * .45, big = fbm(p * 5. + seed), joint = V0.x > 1.5 ? 0. : smoothstep(.0012, -.0012, d), rim = smoothstep(.0005, .0045, -sd),
    worn = smoothstep(-.0125, -.0035, sd + (vn(p * 64. + 3.) - .5) * .016); // the arris has lost its paint and its skin
  vec3 clay = clay_(id) * (.72 + .5 * fbm(p * vec2(34., 60.) + id * 7.));
  vec3 lime = vec3(.40,.375,.335) * (.72 + .5 * fine_), stone = mix(vec3(.30,.29,.275), vec3(.40,.39,.365), fbm(p * vec2(7., 4.) + seed)) * (.80 + .30 * fine_) * (1. - .10 * id.y) * (1. - .22 * smoothstep(.45, .85, vn(vec2(p.x * 38., p.y * 1.6 + seed))));
  vec3 wall_ = V0.x > 1.5 ? stone : mix(clay * (.82 + .34 * fine_), lime, joint);
  // Flakes come off where the wall sticks out and where the damp sits.
  float flake = fbm(p * 21. + seed) * .62 + vn(p * 88.) * .20 + big * .18, off = smoothstep(0., .035, V0.z * .46 + .10 * V0.z * smoothstep(.008, .0, abs(d)) - (flake - .17)) * smoothstep(-.45, -.39, p.y);
  if (V0.x > .5 && V0.x < 1.5) { float on = 1. - smoothstep(0., .03, V0.z * .50 - (fbm(p * 13. + 40.) * .75 + vn(p * 70.) * .25 - .10)); wall_ = mix(wall_, (isDark > .5 ? cPaper * 1.5 + .022 : cPaper * .84) * (.88 + .16 * fine_), on); }
  wall_ *= .80 + .34 * big; // soot and rain
  if (V0.x > 1.5) { vec2 who; float peb = gravel(p * 62., who); wall_ = mix(wall_, mix(vec3(.36,.35,.33) * (.7 + .5 * fine_), pebble(who) * 1.1, smoothstep(.05, -.05, peb)), worn); }
  else wall_ = mix(wall_, mix(clay_(id) * 1.3 * (.62 + .66 * fine_), lime, joint), worn);
  off = max(off, worn);
  // The can leaves a fine grain where the paint is thin.
  vec2 fuv = vec2(p.x + .5, .5 - p.y / 1.2); float a = texture(field, fuv).r, grain = .2 + .6 * fine_, k = smoothstep(grain - .2, grain + .2, a) * (1. - off) * (1. - .30 * joint * fine_);
  vec3 tint = pow(texture(grid, fuv).rgb, vec3(2.2)) * (.90 + .14 * fine_) * (1. - .22 * joint);
  vec3 c = mix(wall_, tint, k); c *= 1. - .42 * smoothstep(-.004, -.0105, h);
  vec2 gs = vec2(cut(p + e.xy) - cut(p - e.xy), cut(p + e.yx) - cut(p - e.yx)) / .0026, rough = vec2(vn(p * 230.), vn(p * 230. + 70.)) - .5;
  vec3 n = normalize(vec3(-g * .62 + rough * mix(.42 + .5 * worn, .20, k) + gs * smoothstep(-.011, 0., sd) * .7, 1.));
  o0 = vec4(n.xy, 0., 0.); o1 = vec4(enc(c), 0.); o2 = vec4(k, 0., rim_(sd), lay(h * rim));
}`,
  light:
    light +
    `${masonry}vec2 SH(vec2 t){ return textureLod(g2, t, 0.).zw; }
float bend(vec2 p){ return 0.; }
// The courses of the front go on round the corner, and in concrete the gravel shows.
vec3 wall(vec2 p, float z, vec2 n){
  bool side = abs(p.x) - .5 > abs(p.y) - .6; vec2 q = clamp(p, -vec2(.4925, .5925), vec2(.4925, .5925)), at = vec2(side ? p.y : p.x, z), id; vec2 g = laid(q, id); float fine = vn(at * 420.) * .6 + vn(at * 170.) * .4; vec3 c; n = normalize(mix(side ? vec2(sign(p.x), 0.) : vec2(0., sign(p.y)), n, .3));
  if (V0.x > 1.5) {
    vec2 who; float d = gravel(at * 62. + (side ? 9. : 0.), who); c = mix(vec3(.34,.33,.31) * (.72 + .5 * fine), pebble(who) * (.85 + .25 * fine), smoothstep(.05, -.05, d));
  } else c = mix(clay_(id) * 1.25 * (.70 + .55 * fine), vec3(.44,.41,.37) * (.75 + .4 * fine), smoothstep(.0050, .0030, side ? g.y : g.x));
  return c * (.26 + .90 * lit(vec3(n, .3))) * mix(1., .60, z / DP.z); }
void main(){
  if (!hit()) return; vec4 m = at(g2); vec2 p = P; vec3 n = up(at(g0).xy), c = dec(at(g1).rgb);
  c *= .36 + .86 * lit(n); if (m.x > 0.) c += m.x * env(bounce(p, n), .42) * (.016 + .16 * fres(p, n));
  done(c * shade());
}`,
};
// A neon sign: letters of thick glass on a plate. V0: glow and the gas of the letters. V1: the gas of the frame and the backing (0 ribbed metal, 1 glazed tiles, 2 old enamel).
// The grid stays for the light, three sheets side by side: glass, tube and the light within the glass; electrodes, light on the plate and the address; bare tubes, their light on the plate, their metal.
// The bare tubes hang `HANG` in front of the plate, which moves behind them.
// The letters are relief. The tube lies in them, and is looked up where the ray gets to after it is bent by the glass.
const neon = {
  deep: [0, 0.032, 0.05, 0.3],
  keep: 'ncw',
  hold: true,
  bake:
    bake +
    `${three}vec2 cv(vec2 p){ return clamp(vec2(p.x + .5, .5 - p.y / 1.2), .002, .998) * vec2(1. / 3., 1.); }
float body(vec2 p){ float b = texture(grid, cv(p)).r; return smoothstep(.40, .92, b); }
void main(){
  vec2 p = uv; float sd = stamp(p), aa = fwidth(p.x);
  if (sd > aa * 3.) { o0 = o1 = vec4(0.); o2 = vec4(0., 0., rim_(sd), 0.); return; }
  float b = body(p), on = smoothstep(.40, .56, texture(grid, cv(p)).r), text = texture(grid, cv(p) + vec2(1. / 3., 0.)).b; vec2 e = vec2(max(.0016, aa), 0.), g = vec2(body(p + e.xy) - body(p - e.xy), body(p + e.yx) - body(p - e.yx)) / (2. * e.x);
  // Blown glass is never quite flat.
  vec2 wave = vec2(vn(p * 26. + seed) - .5, vn(p * 26. + seed + 40.) - .5) * .10 + vec2(vn(p * 75.), vn(p * 75. + 9.)) * .05 - .025, grain = vec2(vn(p * 330.), vn(p * 330. + 7.)) - .5;
  vec2 rim = vec2(stamp(p + e.xy) - stamp(p - e.xy), stamp(p + e.yx) - stamp(p - e.yx)) / (2. * e.x) * smoothstep(-.009, 0., sd);
  // The backing. Its colour is a deep one of the frame's gas; wet is how much it mirrors.
  vec3 deep_ = V1.rgb * .030 + V0.yzw * .008 + vec3(.011,.011,.014), plate; vec2 m = grain * .045; float wet = .35, old = vn(p * 7. + seed) * .5 + vn(p * 19. + seed) * .3 + vn(p * 53.) * .2;
  if (V1.w < .5) { // rolled sheet: flat strips between round ribs
    float t = (fract(p.x * 26. + .5) - .5) * 2., k = smoothstep(.95, .75, abs(t)); m.x += t * .80 * k; plate = deep_ * (.55 + .60 * k); m.y += (vn(p * vec2(500., 14.)) - .5) * .05;
    plate *= .80 + .45 * old; }
  else if (V1.w < 1.5) { // tiles, laid in halves, none of them quite level
    vec2 s = vec2(.1666, .0800), q = p + vec2(.5, .6); float r = floor(q.y / s.y); q.x += mod(r, 2.) * s.x * .5; vec2 id = vec2(floor(q.x / s.x), r), f = (fract(q / s) - .5) * s, a = s * .5 - abs(f); float d = min(a.x, a.y);
    m = (vec2(h1(id + seed), h1(id + seed + 9.)) - .5) * .11 + (vec2(vn(p * 40.), vn(p * 40. + 9.)) - .5) * .05 + sign(f) * smoothstep(.0060, .0015, a) * .65; float joint = smoothstep(.0022, .0010, d);
    plate = mix(deep_ * (.75 + .60 * h1(id + 3.)), vec3(.030,.029,.032) * (.7 + .6 * vn(p * 300.)), joint); m *= 1. - joint; wet = mix(1., .0, joint); }
  else { // enamel over steel: chipped at the rim and around the screws, with rust below the chips
    float chip = smoothstep(.50, .62, old + .30 * smoothstep(-.050, .0, sd) + .22 * smoothstep(.055, .018, length(abs(p) - vec2(.452, .552))) - .10), run = smoothstep(.45, .85, vn(vec2(p.x * 60., p.y * 3. + seed))) * smoothstep(.45, .7, old);
    plate = deep_ * (.95 + .35 * old); plate = mix(plate, vec3(.075,.030,.014), run * .35); plate = mix(plate, mix(vec3(.085,.032,.014), vec3(.050,.050,.055), vn(p * 90.)), chip); m += (vec2(vn(p * 9.), vn(p * 9. + 4.)) - .5) * .10 + chip * grain * .5; wet = .65 * (1. - chip); }
  // Four screws.
  vec2 hq = abs(p) - vec2(.4585, .5585); float sr = length(hq); if (sr < .0135) { vec2 dir = hq * sign(p) / max(sr, 1e-4), sp = vec2(p.x * .8 + p.y * .6, p.y * .8 - p.x * .6), sc = vec2(.4585 * sign(p.x), .5585 * sign(p.y)); float slot = abs((sc.x * .8 + sc.y * .6) - sp.x); m = dir * smoothstep(.004, .0125, sr) * .9; plate = vec3(.16,.155,.15) * (slot < .0016 ? .12 : 1.) * smoothstep(.0135, .0120, sr); wet = .6; }
  o0 = vec4(normalize(vec3(mix(m + rim * .9, -g * .020 + wave, on), 1.)).xy, 0., 0.);
  o1 = vec4(enc(mix(plate, vec3(.62,.60,.58), text * .75)), 0.); o2 = vec4(mix(wet, b, on), on, rim_(sd), lay(.032 * sqrt(b)));
}`,
  light:
    light +
    `const float HANG = .020;
vec2 SH(vec2 t){ return textureLod(g2, t, 0.).zw; }
float bend(vec2 p){ return 0.; }
vec3 sheet(vec2 q, float part, float l){ return textureLod(g3, (clamp(vec2(q.x + .5, .5 - q.y / 1.2), .004, .996) + vec2(part, 0.)) * vec2(1. / 3., 1.), l).rgb; }
vec3 wall(vec2 p, float z, vec2 n){ return vec3(.050,.048,.054) * (.35 + 1.1 * lit(vec3(n, .3))) + env(bounce(p, vec3(n, .25)), .4) * .035; }
void main(){
  if (!hit()) return; vec4 w = at(g2); vec2 p = P; vec3 gas = V0.yzw, n = up(at(g0).xy), c = dec(at(g1).rgb); float glow = V0.x, px = log2(max(1., aa * float(textureSize(g3, 0).y) / 1.2));
  // The backing in the light of all tubes. A slope is lit from the side where the light is stronger, and what is smooth mirrors the tubes themselves.
  vec3 other = V1.rgb; vec2 e = vec2(.018, 0.); float near = sheet(p, 1., 3.).g, rim = sheet(p, 2., 3.).g;
  vec2 to = vec2(sheet(p + e, 1., 3.).g - sheet(p - e, 1., 3.).g, sheet(p + e.yx, 1., 3.).g - sheet(p - e.yx, 1., 3.).g), to2 = vec2(sheet(p + e, 2., 3.).g - sheet(p - e, 2., 3.).g, sheet(p + e.yx, 2., 3.).g - sheet(p - e.yx, 2., 3.).g);
  float k1 = max(0., near * (.75 + .25 * n.z) + dot(n.xy, to) * 3.), k2 = max(0., rim * (.75 + .25 * n.z) + dot(n.xy, to2) * 3.); float wet = w.y > 0. ? 0. : w.x;
  vec3 plate = c * ((.30 + .75 * lit(n)) * shade() + ((gas + .03) * k1 * 7. + (other + .02) * k2 * 2.5) * glow) + (gas * k1 * k1 * .05 + other * k2 * k2 * .018) * glow + env(bounce(p, n), .45) * (.012 + .05 * wet + .16 * fres(p, n));
  if (wet > 0.) { vec2 m = p + n.xy * .13 + S * .03; plate += (gas * pow(sheet(m, 0., 4.5).b, 1.5) * .34 + other * sheet(m, 2., 4.).r * .40) * wet * glow * (.35 + .65 * smoothstep(.02, .35, length(n.xy))); }
  vec3 g = vec3(0.);
  if (w.y > 0.) {
    vec2 q = p + S * max(0., Z - .008) * .7 - n.xy * .011; vec3 a = sheet(q, 0., px), back = sheet(p + S * Z * .7 + n.xy * .016, 0., px + 1.); float coil = sheet(q, 1., px).r, t = a.g, in_ = a.b;
    // Coloured glass: black where it is thick and far from the tube, clear and full of light near it. A second, dimmer tube is its reflection in the back of the glass.
    float deep_ = in_ * in_ * .85 + .035 + .13 * back.b; deep_ *= .72 + .75 * pow(.5 + .5 * cos(in_ * 21. + 1.), 5.) + .30 * vn(p * vec2(34., 9.) + seed); g = gas * gas * deep_ * 1.2 + gas * deep_ * .5;
    float line = smoothstep(.10, .42, w.x) * smoothstep(.80, .42, w.x); g += gas * line * (.10 + .5 * in_) ;
    // The gas: the hotter, the paler.
    float hot = t * t; vec3 pale = mix(vec3(.030,.034,.030), vec3(.022,.060,.009), smoothstep(.20, .55, gas.r - max(gas.g * .6, gas.b))), burn = (gas + pale) * (hot * 1.6 + hot * hot * hot * hot * 10.); g = mix(g, burn, smoothstep(.12, .55, t)); g = mix(g, gas * .22 + vec3(.02) + burn * .10, coil * .82);
    g *= mix(.55, 1., glow * .5 + .25) * 1.35;
    vec3 r = bounce(p, n); g += min(env(r, .03), 1.6) * (.014 + .40 * fres(p, n)) + pow(max(0., dot(r, SUN)), 60.) * .5;
  }
  vec3 all = mix(plate, g, w.y);
  // The bare tubes, with their shadow on the plate, metal ends and clips.
  vec3 f = sheet(p + S * (Z - HANG), 2., px); all *= 1. - .45 * sheet(p + vec2(-.006, .010), 2., px + 1.5).r * (1. - w.y);
  float r_ = f.r, h2 = r_ * r_; vec3 pale2 = mix(vec3(.030,.034,.030), vec3(.022,.060,.009), smoothstep(.20, .55, other.r - max(other.g * .6, other.b))), tube_ = (other + pale2) * (.25 + h2 * 1.5 + h2 * h2 * h2 * 6.) * mix(.55, 1., glow * .5 + .25) * .85;
  all = mix(all, tube_, smoothstep(.10, .55, r_)); all = mix(all, vec3(.055,.052,.055) + other * .16 * rim + vec3(.25) * smoothstep(.7, 1., f.b) * lit(vec3(0.,0.,1.)) * .3, smoothstep(.2, .7, f.b));
  done(all);
}`,
};
/** `keep`: textures the bake writes. `hold`: the light reads the grid too. `photo`: a picture drawn before the bake. */
interface Shader {
  bake: string;
  light: string;
  keep: string;
  /** Lowest and highest point of the relief, thickness of the body, how much wider it gets downwards. */
  deep: number[];
  hold?: boolean;
  photo?: string;
}
export const SHADERS: Record<Style, Shader> = {
  engraving,
  foil,
  patch,
  enamel,
  tile,
  pearl,
  water,
  receipt,
  glass,
  screen,
  insert,
  board,
  graffiti,
  neon,
};
