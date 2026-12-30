// The other side of every card: the same object in the same material, with a calm place to write on.
// A back is one more bake. It fills the textures of its material exactly as the front does, so the light, the thickness and the cut sides are shared.
// Only the collection turns cards over, so these shaders are not a part of the engine that a page loads.
import { renderer } from './resources';
import type { Style } from './types';

export interface Back {
  bake: string;
  /** Pictures of the front that are needed here; the other ones are empty. */
  from?: readonly ('field' | 'grid' | 'label')[];
}

const { bake, blocks, brickwork, crumple, four, masonry, plate, three } = renderer();

// Seen from behind, the outline is mirrored.
const rear = `${bake}
float out_(vec2 p){ return stamp(vec2(-p.x, p.y)); }
vec2 rise_(vec2 p){ vec2 e = vec2(.0016, 0.); return vec2(out_(p + e.xy) - out_(p - e.xy), out_(p + e.yx) - out_(p - e.yx)) / .0032; }
vec2 boxs(vec2 p, vec2 b, float r){ vec2 e = vec2(.0012, 0.); return vec2(box(p + e.xy, b, r) - box(p - e.xy, b, r), box(p + e.yx, b, r) - box(p - e.yx, b, r)) / .0024; }
float on_(float d, float aa){ return 1. - smoothstep(-aa, aa, d); }
float sq(float x){ return x * x; }
vec2 rub_(vec2 p, float k){ return vec2(vn(p * k), vn(p * k + 31.)) - .5; }
// The head of a screw: how much of it is here; its lean and its colour.
float screw(vec2 p, vec2 at, float r, float aa, out vec2 lean, out float shade_){ vec2 q = p - at; float l = length(q), a = h1(at * 7. + 3.) * 3., s = abs(q.x * cos(a) + q.y * sin(a)), t = abs(q.y * cos(a) - q.x * sin(a)); lean = q / max(l, 1e-4) * smoothstep(r * .35, r, l) * .8; float cross_ = min(max(s - r * .13, t - r * .62), max(t - r * .13, s - r * .62)); shade_ = mix(1., .10, on_(cross_, aa)) * mix(.35, 1., on_(l - r * .90, aa)); return on_(l - r, aa); }
`;
// Gummed paper with a watermark; the print shows through a little.
const engraving = `${rear}${three}${plate}
void main(){
  vec2 p = uv, q = vec2(-p.x, p.y); float aa = fwidth(p.x), sd = out_(p) + (vn(q * 130.) - .5) * .0022 + (vn(q * 50.) - .5) * .002;
  if (sd > aa * 3.) { o0 = o1 = vec4(0.); o2 = vec4(0., 0., rim_(sd), 0.); return; }
  float fib = vn(p * vec2(310., 120.)) * .5 + vn(p * vec2(110., 340.) + 9.) * .5; vec3 paper = cPaper * (isDark > .5 ? .86 + .34 * fib : .90 + .12 * fib);
  float film = smoothstep(.001, -.003, sd + .007 + (vn(p * 16. + seed) - .5) * .008), wave = vn(vec2(p.x * 3. + seed, p.y * 46.)) * .6 + vn(vec2(p.x * 7., p.y * 110.)) * .4;
  vec3 c = paper * mix(vec3(1.), isDark > .5 ? vec3(1.18, 1.12, 1.) : vec3(1., .965, .865), film * (.75 + .35 * wave));
  float ghost = tone_(q) * smoothstep(.004, -.004, box(q - mid_(), half_(), .003)); c = mix(c, isDark > .5 ? mix(c, cA, .35) : c * mix(vec3(1.), cA, .5), ghost * .20);
  vec2 w = p / .148; w.x += mod(floor(w.y), 2.) * .5; w = abs(fract(w) - .5); float star = sqrt(w.x) + sqrt(w.y) - .56, thin = smoothstep(.03, -.03, star); c *= 1. + thin * (isDark > .5 ? .45 : .07);
  vec3 n = normalize(vec3(rub_(p, 150.) * .15 + rub_(p, 3.2) * .22 + vec2(0., wave - .5) * .05 * film + rise_(p) * smoothstep(-.008, 0., sd) * .35, 1.));
  o0 = vec4(n.xy, 0., 0.); o1 = vec4(enc(c), 0.); o2 = vec4(film * .55, 0., rim_(sd), 0.);
}`;

// A panel in the dark ink of the site; around it the foil is left open, with a braid as on a banknote.
const foil = `${rear}${three}
void main(){
  vec2 p = uv; float sd = out_(p), aa = fwidth(p.x) * 1.1;
  if (sd > aa * 3.) { o0 = o1 = vec4(0.); o2 = vec4(0., 0., rim_(sd), 0.); return; }
  const vec2 B = vec2(.452, .552); float win = box(p, B, .016); vec2 q = abs(p) - B; bool v = q.x > q.y; float t = v ? p.y : p.x, len = v ? B.y : B.x, deep = -win, foil_ = 0.;
  float n_ = floor(len * 2. / .052 + .5), a = (t / len * .5 + .5) * n_ * PI; float ends = smoothstep(.030, .044, len - abs(t));
  for (int i = 0; i < 4; i++) { float f = .026 + .0105 * sin(a + float(i) * PI * .5); foil_ = max(foil_, on_(abs(deep - f) - .0011, aa) * ends); }
  // A rosette where two braids meet.
  vec2 c0 = (B - .026) * sign(p), r = p - c0; float l = length(r), an = atan(r.y, r.x); for (int i = 0; i < 2; i++) foil_ = max(foil_, on_(abs(l - .0125 - .0050 * sin(an * 6. + float(i) * PI)) - .0010, aa)); foil_ = max(foil_, on_(l - .0036, aa));
  foil_ = max(foil_, on_(abs(deep - .0065) - .0009, aa)); foil_ = max(foil_, on_(abs(deep - .0465) - .0009, aa));
  float ink = on_(win, aa) * (1. - foil_); vec2 cell = floor(p * 330.); float rnd = h1(cell), tw = (rnd - .5) * .16; vec2 g = v && deep < .048 ? vec2(1., 0.) : vec2(0., 1.); g = mat2(cos(tw), -sin(tw), sin(tw), cos(tw)) * g;
  vec3 n = normalize(vec3(rub_(p, 9.) * .05 + (vec2(rnd, h1(cell + 7.3)) - .5) * .03 + rise_(p) * smoothstep(-.012, 0., sd) * .5 + boxs(p, B, .016) * exp(-sq(win / .005)) * .3 * sign(win), 1.));
  o0 = vec4(n.xy, g); o1 = vec4(enc(vec3(1.)), .334); o2 = vec4(ink, 0., rim_(sd), 0.);
}`;

// Canvas in the same overlocked edge, and a woven label sewn on by its corners.
const patch = `${rear}${four}
void main(){
  vec2 p = uv; float aa = fwidth(p.x); vec2 B = vec2(.5, .6); float sd = box(p, B, .055) + (vn(vec2(-p.x, p.y) * 46.) - .5) * .004;
  if (sd > aa * 3.) { o0 = o1 = o3 = vec4(0.); o2 = vec4(0., 0., rim_(sd), lay(0.)); return; }
  vec3 c, base, K = normalize(vec3(-.45, .8, .8)); float bw = .043, hh = -.007; vec2 shine = vec2(0.), way = vec2(1., 0.);
  if (sd > -bw) {
    vec2 q = abs(p) - (B - .055), dir; float s; if (q.x > 0. && q.y > 0.) { s = atan(q.y, q.x) * .04; dir = normalize(q) * sign(p); } else if (q.x > q.y) { s = p.y; dir = vec2(sign(p.x), 0.); } else { s = p.x; dir = vec2(0., sign(p.y)); }
    float x = (sd + bw * .5) / (bw * .5), k = (s - x * .0045) * 118., f = fract(k) * 2. - 1., roll = sqrt(max(0., 1. - x * x)); base = isDark > .5 ? cA : cInk;
    vec3 n = normalize(vec3(vec2(-dir.y, dir.x) * f * .8 + dir * x * .8, roll + .25)); c = base * (.9 + .2 * h1(vec2(floor(k), 3.))) * (1.15 * clamp(dot(n, K), 0., 1.) + .22) * (1. - .45 * f * f);
    hh = x > 0. ? .012 * roll : mix(-.007, .012, roll); shine.x = (1. - .75 * f * f) * .8; way = dir;
  } else {
    // Twill: every thread goes over two and under one, a step further in each row.
    vec2 w = p / .0088, i = floor(w), f = fract(w) * 2. - 1.; float up = step(1.5, mod(i.x + i.y, 3.)), x = up > .5 ? f.x : f.y, soft = clamp(1.6 - aa / .0088 * 2., 0., 1.);
    base = cPaper * (isDark > .5 ? .8 : .58); c = base * (.94 + .12 * vn(p * 7.)) * mix(.80, (.55 + .50 * sqrt(max(0., 1. - x * x))) * (.90 + .20 * up), soft) * (1. - .55 * smoothstep(-bw - .022, -bw, sd));
    const vec2 L = vec2(.402, .502); float d = box(p, L, .008) + (vn(p * 90.) - .5) * .0014, m = on_(d, aa); c *= 1. - .45 * smoothstep(.016, .0, box(p - vec2(.003, -.005), L, .008)) * (1. - m);
    if (m > 0.) {
      // Satin: fine rows, a border woven in the color of the site.
      float row = p.y / .0052, fr = fract(row) * 2. - 1., s2 = clamp(1.6 - aa / .0052 * 2., 0., 1.); vec3 yarn = mix(cPaper, vec3(isDark > .5 ? .0 : .9), .06); float edge_ = on_(abs(d + .019) - .0030, aa); yarn = mix(yarn, cA, edge_);
      vec3 cs = yarn * (.80 + .05 * vn(vec2(p.x * 9., floor(row)))) * (1. - .16 * s2 * fr * fr) * mix(.72, 1., smoothstep(0., -.006, d));
      c = mix(c, cs, m); base = mix(base, yarn, m); shine = vec2(.10 * m, 0.); way = vec2(1., 0.); hh = mix(hh, .0005, m);
    }
    // Two crossed stitches in every corner of the label.
    vec2 q = p - sign(p) * (L - .0185); vec2 u = vec2(q.x + q.y, q.y - q.x) * .7071; for (int k = 0; k < 2; k++) { vec2 z = k == 0 ? u : u.yx; float s = max(abs(z.x) - .0205, abs(z.y) - .0042), a = on_(s, aa), r = z.y / .0042; if (a > 0.) { base = mix(base, isDark > .5 ? cA : cInk, a); c = mix(c, base * (.55 + .75 * sqrt(max(0., 1. - r * r))) * (.86 + .14 * sin(z.x * 900. + r * 2.)), a); shine = vec2(.7 * (1. - .7 * r * r), 0.); way = k == 0 ? vec2(.7071) : vec2(-.7071, .7071); hh = .0035 * (1. - .6 * r * r); } }
  }
  o0 = vec4(enc(c), 1.); o1 = vec4(enc(base * .55 + .1), 1.); o2 = vec4(shine / 1.4, rim_(sd), lay(hh)); o3 = vec4(way * .5 + .5, 0., 1.);
}`;

// The bare metal under the enamel: polished and turned at the rim, sandblasted in the middle, with three small hallmarks.
const enamel = `${rear}${three}
void main(){
  vec2 p = uv; float aa = fwidth(p.x), sd = out_(p);
  if (sd > aa * 3.) { o0 = o1 = vec4(0.); o2 = vec4(rim_(sd), lay(0.), 0., 0.); return; }
  vec3 metal = V0.x < .5 ? vec3(1.,.74,.36) : V0.x < 1.5 ? vec3(.86,.87,.9) : vec3(.98,.56,.38); const vec2 F = vec2(.434, .534); float d = box(p, F, .014), hh = 0., sort = 0.; vec2 lean = rise_(p) * smoothstep(-.02, 0., sd) * .8; vec3 c = metal;
  if (d > 0.) {
    // Turned on a lathe: two waves of cuts cross each other all the way round.
    vec2 q = abs(p) - F; bool v = q.x > q.y; float t = v ? p.y : p.x, w = max(q.x, q.y), band = smoothstep(.010, .013, w) * smoothstep(.054, .051, w) * (p.y < 0. && !v ? smoothstep(.075, .090, abs(p.x)) : 1.); float a = sin(t * 260. + 2.2 * sin(w * 150.)), b = sin(t * 260. - 2.2 * sin(w * 150.)); lean += (v ? vec2(0., 1.) : vec2(1., 0.)) * (a > b ? cos(t * 260. + 2.2 * sin(w * 150.)) : cos(t * 260. - 2.2 * sin(w * 150.))) * .30 * band * (.5 + V0.y * .5); lean -= boxs(p, F, .014) * smoothstep(.007, 0., d) * .75; lean += rub_(p, 260.) * .05;
  } else {
    float grain = h1(floor(p * 900.)) * .5 + vn(p * 420.) * .5, edge_ = smoothstep(0., -.010, d); hh = DP.x * .55 * smoothstep(0., -.005, d); sort = 1.;
    c = metal * mix(vec3(dot(metal, vec3(.33))), vec3(1.), .85) * (.54 + .10 * grain + .10 * (p.y + .3) + .05 * vn(p * 3. + seed)) * mix(.55, 1., edge_);
  }
  for (int i = 0; i < 3; i++) { vec2 q = p - vec2(float(i - 1) * .040, -.567); float k = i == 0 ? length(q * vec2(.72, 1.)) - .0105 : i == 1 ? box(q, vec2(.0125, .0100), .003) : max(abs(q.x) * .9 + abs(q.y) * .9 - .0135, 0.) - .0005; if (k < .003) { float in_ = on_(k, aa); vec2 z = q / .010; float sign_ = i == 0 ? length(z) - .42 : i == 1 ? min(abs(z.x) - .14, abs(z.y) - .16) : abs(length(z) - .40) - .16; c = mix(c, metal * mix(.24, 1.05, on_(sign_, aa / .010)), in_); lean *= 1. - in_; } }
  o0 = vec4(normalize(vec3(lean, 1.)).xy, 0., 0.); o1 = vec4(enc(c), sort); o2 = vec4(rim_(sd), lay(hh), 0., 0.);
}`;

// Fired clay without glaze, with ridges for the mortar. The glaze of the front has run over the edge here and there.
const tile = `${rear}${four}
void main(){
  vec2 p = uv; float aa = fwidth(p.x), sd = out_(p);
  if (sd > aa * 3.) { o0 = o1 = o2 = vec4(0.); o3 = vec4(0., 0., rim_(sd), lay(0.)); return; }
  float big = vn(p * 4. + seed) * .5 + vn(p * 13. + seed) * .3 + vn(p * 41.) * .2, fine_ = vn(p * 300.) * .5 + vn(p * 150. + 7.) * .5;
  vec3 clay = mix(vec3(.47,.31,.215), vec3(.60,.43,.31), big) * (.90 + .18 * fine_); for (int i = 0; i < 2; i++) { vec2 u = p * (i == 0 ? 120. : 74.) + float(i) * 5. + seed, k = floor(u); float r_ = .10 + .24 * h1(k + 4.); clay = mix(clay, i == 0 ? vec3(.24,.14,.095) : vec3(.74,.60,.47), step(.955, h1(k)) * smoothstep(r_ + .10, r_ - .06, length(fract(u) - .5 + (vec2(h1(k + 2.), h1(k + 3.)) - .5) * .3 + rub_(p, 400.) * .2)) * .55); }
  const vec2 F = vec2(.408, .508); float d = box(p, F, .022), hh = 0.; vec2 lean = rub_(p, 95.) * .16 + rub_(p, 9.) * .10;
  if (d > 0.) { float t = p.x / .0385 + .5, f = (fract(t) - .5) * 2., wall_ = min(d, -sd), g = smoothstep(.62, .44, abs(f)) * smoothstep(.004, .012, wall_); hh = DP.x * g; lean.x += sign(f) * smoothstep(.40, .50, abs(f)) * smoothstep(.70, .60, abs(f)) * -.7 * smoothstep(.004, .012, wall_); clay *= 1. - .30 * g; }
  lean += rise_(p) * smoothstep(-.014, 0., sd) * .7; clay *= 1. - .25 * exp(-abs(d) / .0035);
  // The run of the glaze.
  float run = sd + .004 + .030 * smoothstep(.56, .86, vn(vec2(-p.x, p.y) * 9. + seed)) + (vn(p * 50.) - .5) * .006, k = smoothstep(-aa, aa * 2., run); vec3 glaze = isDark > .5 ? mix(cPaper, cA, .10) + .006 : mix(cPaper, vec3(.90,.88,.83), .5); clay = mix(clay, glaze * .92, k); hh = mix(hh, 0., k);
  o0 = vec4(normalize(vec3(lean * (1. - .8 * k), 1.)).xy, 0., 0.); o1 = vec4(enc(clay), 1.); o2 = vec4(0.); o3 = vec4(mix(.02, 1., k), 0., rim_(sd), lay(hh));
}`;

// Plain lacquer: a double line of gold, four small pieces of shell, dust that thickens towards the edge.
const pearl = `${rear}${four}
void main(){
  vec2 p = uv; float aa = fwidth(p.x), sd = out_(p);
  if (sd > aa * 3.) { o0 = o1 = o2 = vec4(0.); o3 = vec4(0., 0., rim_(sd), 0.); return; }
  float a = max(box(p, vec2(.452, .552), .004), .098 - length(abs(p) - vec2(.5, .6))), b = max(box(p, vec2(.440, .540), .004), .112 - length(abs(p) - vec2(.5, .6))); float gold = max(on_(abs(a) - .0014, aa), on_(abs(b) - .0006, aa));
  // A flower of four petals in the hollow of every corner.
  vec2 q = abs(p) - vec2(.4585, .5585), u = vec2(q.x + q.y, q.x - q.y) * .7071, id = vec2(0.); float best = 1., vein = 0.; for (int k = 0; k < 2; k++) { vec2 z = k == 0 ? u : u.yx; float x = abs(z.x) / .0235, w = abs(z.y) - .0078 * sqrt(max(0., 4. * x * (1. - x))) * (x < 1. ? 1. : 0.) + (x < 1. ? .0008 : 1.); if (w < best) { best = w; id = vec2(float(k) * 2. + step(0., z.x), 5.) + sign(p) * 3.; vein = on_(abs(z.y) - .0006, aa); } } gold = max(gold, on_(length(q) - .0034, aa)); if (length(q) < .0046) best = 1.;
  float mk = on_(best, aa); vec2 dc = floor(p * 260.), df = fract(p * 260.) - .5; float near = smoothstep(.17, 0., -b), dust = step(1. - (.085 * near * near + .0012) * (.4 + V0.y * .6), h1(dc)) * smoothstep(.42, .2, length(df + (vec2(h1(dc + 2.), h1(dc + 4.)) - .5) * .4)) * step(b, 0.);
  float an = h1(id) * 6.28, r1 = h1(id + 5.); vec2 g = vec2(cos(an), sin(an)); vec3 n = normalize(vec3(g * .13 + rub_(p + id, 40.) * .16, 1.)), ng = normalize(vec3(rub_(p, 160.) * .5, 1.)); if (dust > 0.) ng = normalize(vec3((vec2(h1(dc + 8.), h1(dc + 9.)) - .5) * .9, 1.));
  float ph = vn(p * 26. + id * 7.) * .55 + r1 * .6; vec3 nc = normalize(vec3(rise_(p) * smoothstep(-.016, 0., sd) * .8 + rub_(p + 5., 3.) * .03, 1.));
  o0 = vec4(n.xy, ng.xy); o1 = vec4(nc.xy, fract(ph), floor(an / 6.2832 * 63.99) * 32. + floor(r1 * 31.99)); o2 = vec4(enc(vec3(1. - .5 * vein)), dust); o3 = vec4(mk, gold * (1. - mk), rim_(sd), 0.);
}`;

// The bare side of the sheet. The paint was wet: the mountains have soaked through, and some water ran round the edge.
const water = `${rear}${three}
float fb(vec2 p){ return vn(p) * .5 + vn(p * 2.03 + 7.) * .27 + vn(p * 4.1 + 3.) * .15 + vn(p * 8.3) * .08; }
float ridge(int i, float x){ return R[i].x + R[i].y * textureLod(field, vec2(clamp(x / .94 + .5, .002, .998), (float(i) + .5) / 8.), 0.).r; }
float tooth(vec2 p){ return vn(p * 190.) * .45 + vn(p * 380. + 5.) * .40 + vn(p * 80.) * .15; }
void main(){
  vec2 p = uv, q = vec2(-p.x, p.y); float aa = fwidth(p.x), sd = out_(p);
  if (sd > aa * 3.) { o0 = o1 = vec4(0.); o2 = vec4(0., 0., rim_(sd), 0.); return; }
  vec3 A = cA, B = cB; if (V1.x > .5) { if (V1.x < 1.5) { A = vec3(.055,.13,.30); B = vec3(.16,.32,.52); } else if (V1.x < 2.5) { A = vec3(.30,.13,.045); B = vec3(.50,.29,.13); } else { A = vec3(.07,.22,.12); B = vec3(.22,.40,.30); } } A = clamp(A, .05, .95); B = clamp(B, .08, .95);
  vec3 c = vec3(.92,.90,.845) * (.98 + .04 * vn(p * 40.)); float g = tooth(p + 3.), soft = fb(q * 7. + seed), in_ = smoothstep(0., -.07, box(q - vec2(0., .0275), vec2(.45, .52), .02) + (soft - .5) * .07);
  for (int i = 1; i < N; i++) { float t = float(i) / float(N - 1), y = ridge(i, q.x + (fb(q * 12.) - .5) * .02), m = smoothstep(-.010, .012, y - q.y + (soft - .5) * .035); c *= pow(mix(B, A, t), vec3(m * in_ * smoothstep(-.40, -.20, q.y + (soft - .5) * .25) * (.020 + .075 * soft * soft) * (.7 + .6 * g))); }
  float wet = sd + .010 + (fb(q * 5. + seed * 2.) - .5) * .085; c *= pow(A, vec3(smoothstep(0., .022, wet) * .26 + .16 * exp(-sq(wet / .0035))) * (.75 + .5 * g));
  vec2 e = vec2(.0018, 0.), gt = vec2(tooth(p + 3. + e.xy) - tooth(p + 3. - e.xy), tooth(p + 3. + e.yx) - tooth(p + 3. - e.yx)); vec3 n = normalize(vec3(-gt * .55 + rub_(q + seed, 2.6) * .26 + rise_(p) * smoothstep(-.012, 0., sd) * .35, 1.));
  o0 = vec4(n.xy, 0., 0.); o1 = vec4(enc(c), 0.); o2 = vec4(0., 0., rim_(sd), 0.);
}`;

// The unprinted side of the roll, crumpled the same way, with the pale marks of the paper mill.
const receipt = `${rear}${three}
${crumple}void main(){
  vec2 p = uv, q = vec2(-p.x, p.y); float aa = fwidth(p.x), sd = out_(p) + (abs(p.x) > .398 ? 0. : (vn(q * 210.) - .5) * .0014 * smoothstep(.55, .57, abs(p.y)));
  if (sd > aa * 3.) { o0 = o1 = vec4(0.); o2 = vec4(0., 0., rim_(sd), 0.); return; }
  float fib = vn(p * vec2(300., 90.)) * .5 + vn(p * vec2(90., 320.) + 7.) * .5; vec3 paper = mix(vec3(.93,.925,.90), isDark > .5 ? cA : cPaper, .10) * (.90 + .10 * fib), c = paper;
  vec2 w = mat2(.940, .342, -.342, .940) * p / vec2(.155, .092); w.x += mod(floor(w.y), 2.) * .5; vec2 f = (fract(w) - .5) * vec2(.155, .092); float mark = min(abs(length(f + vec2(.019, 0.)) - .0092) - .0014, min(box(f - vec2(.013, .0045), vec2(.0170, .0013), .001), box(f - vec2(.009, -.0045), vec2(.0130, .0013), .001))); c *= mix(vec3(1.), mix(min(cA * 1.4 + .1, vec3(1.)), vec3(1.), .55), on_(mark, aa * 1.3) * .85 * (.6 + .4 * vn(p * 60.)));
  vec3 f1 = facet(q + .02 * vn(q * 9.), 5.), f2 = facet(q + 3.1, 11.); float cr = V0.x, crease = (1. - smoothstep(0., .035, f1.z)) * .8 + (1. - smoothstep(0., .05, f2.z)) * .35, fold = exp(-sq((p.y - .13) / .006)) * smoothstep(.1, .5, cr), curl = smoothstep(.36, .62, abs(p.y));
  vec2 lean = -(vec2(-1., 1.) * (f1.xy * .40 + f2.xy * .24 + rub_(q + seed, 7.) * .5) * cr + vec2(p.x * .14, sin(p.y * 5.2 + seed) * .10 + sign(p.y) * curl * .42 + (p.y > .13 ? .05 : -.05) * smoothstep(.1, .5, cr))) + rub_(p, 130.) * .05;
  c *= 1. + crease * cr * .08; c *= 1. - .14 * fold; o0 = vec4(normalize(vec3(lean, 1.)).xy, 0., 0.); o1 = vec4(enc(c), 0.); o2 = vec4(0., 0., rim_(sd), 0.);
}`;

// The same wall from the other room: one large sandblasted block in place of the small ones in the middle.
const glass = blocks(`  float pd = box(p, vec2(.412, .512), .024);
  if (pd < .0062) {
    vec2 k = vec2(.0016, 0.); d = -pd; g = -vec2(box(p + k.xy, vec2(.412, .512), .024) - box(p - k.xy, vec2(.412, .512), .024), box(p + k.yx, vec2(.412, .512), .024) - box(p - k.yx, vec2(.412, .512), .024)) / .0032; vec2 grit = vec2(vn(p * 330.), vn(p * 330. + 9.)) - .5;
    if (d > 0.) { rim = smoothstep(.030, .002, d); inner = 0.; bent = g * rim * .20 + grit * .03; n = normalize(vec3(-g * smoothstep(.020, 0., d) * .85 + grit * .22, 1.)); float mat_ = smoothstep(.012, .020, d); solid = .86 * mat_ + smoothstep(aa, 0., d) * (1. - mat_); c = mix(vec3(1.), mix(vec3(.70,.75,.73), cPaper, isDark > .5 ? .0 : .3) * (.96 + .06 * vn(p * 240.)) * (.95 + .10 * vn(p * 5. + seed)), mat_); }
    else { solid = 1.; c = cement * (.80 + .25 * vn(p * 210.) + .15 * vn(p * 60.)) * .72; }
  }
`);

// The back of the case: slots for air, four screws, the sockets, and a large paper label.
const screen = `${rear}${three}
void main(){
  vec2 p = uv; float aa = fwidth(p.x), sd = out_(p); vec3 body = V1.y < .5 ? vec3(.56,.53,.45) : V1.y < 1.5 ? vec3(.26,.275,.28) : V1.y < 2.5 ? vec3(.035,.036,.038) : mix(cB, vec3(.4), .45);
  if (sd > aa * 3.) { o0 = o1 = vec4(0.); o2 = vec4(0., 0., rim_(sd), lay(0.)); return; }
  vec2 lean = rise_(p) * smoothstep(-.022, 0., sd) * .8 + rub_(p, 260.) * .16; float hh = 0.; vec3 c = body * (.94 + .10 * vn(p * 5. + seed + 9.));
  // Slots above.
  { vec2 q = p - vec2(0., .525); float x = clamp(floor(q.x / .0215 + .5), -14., 14.) * .0215, s = box(vec2(q.x - x, q.y), vec2(.0056, .034), .0055); float in_ = on_(s, aa); c *= mix(1., .10, in_); hh = mix(hh, -.036, smoothstep(.0005, -.003, s)); lean.x += (q.x - x) * 90. * exp(-sq(s / .003)) * .5; }
  // Sockets below: power, a round one, a wide one with pins, a knob.
  { vec2 a = p - vec2(-.300, -.478), b = p - vec2(-.105, -.478), e = p - vec2(.120, -.478), k = p - vec2(.335, -.478); vec3 metal = vec3(.42,.43,.45);
    float A = max(box(a, vec2(.066, .044), .008), (abs(a.x) + a.y) - .088), pins = min(length(a) - .0075, min(length(a - vec2(-.030, -.008)) - .0075, length(a - vec2(.030, -.008)) - .0075)); if (A < .010) { c = body * .30; hh = 0.; } if (A < 0.) { c = vec3(.012); hh = DP.x * smoothstep(0., -.004, A); if (pins < 0.) { c = metal; hh = -.012; } }
    float Bd = length(b); if (Bd < .047) { c = metal * (.7 + .3 * smoothstep(.047, .040, Bd)); lean += b / .047 * .35; } if (Bd < .036) { c = vec3(.015); hh = DP.x * .6; float an = atan(b.x, -b.y), ka = floor(an / .7 + .5) * .7; vec2 h = b - vec2(sin(ka), -cos(ka)) * .0215; if (abs(ka) < 2.9 && length(h) < .0050) { c = metal * 1.3; hh = -.010; } }
    float E = box(vec2(e.x + sign(e.x) * e.y * .22, e.y), vec2(.092, .024), .012); vec2 hole = vec2(abs(e.x) - .122, e.y); if (box(e, vec2(.140, .036), .006) < 0.) { c = metal * (.92 + .1 * vn(p * vec2(30., 600.))); lean = rub_(p, 200.) * .1; if (length(hole) < .0095) { c = metal * .5; lean = hole * 60.; } } if (E < 0.) { c = vec3(.018,.020,.030); hh = -.010 * smoothstep(0., -.003, E); float r_ = step(0., e.y); vec2 z = vec2(mod(e.x + r_ * .0072, .0144) - .0072, abs(e.y) - .0085); if (length(z) < .0036 && E < -.006) { c = vec3(.80,.60,.28); } }
    float kn = length(k); if (kn < .040) { c = body * .35; } if (kn < .033) { float an = atan(k.y, k.x); c = vec3(.030) + .02 * smoothstep(.026, .022, kn); lean = k / .033 * (.4 + .3 * sin(an * 26.) * step(.024, kn)); hh = .006; if (abs(k.x) < .0022 && k.y > .006) c = vec3(.70); } }
  for (int i = 0; i < 4; i++) { vec2 s = vec2(i % 2 == 0 ? -.455 : .455, i < 2 ? .553 : -.553), l; float sh, a = length(p - s); if (a < .024) { c *= mix(.45, 1., smoothstep(.016, .024, a)); hh = -.008 * smoothstep(.024, .018, a); } a = screw(p, s, .0145, aa, l, sh); if (a > 0.) { c = mix(c, vec3(.30,.30,.31) * sh, a); lean = l; } }
  // The label: thick paper, a line around it, one corner a little lifted by the years.
  { const vec2 L = vec2(.418, .420); vec2 q = p - vec2(0., .045); float d = box(q, L, .020), m = on_(d, aa); c *= 1. - .35 * smoothstep(.008, 0., box(q - vec2(.002, -.004), L, .020)) * (1. - m); if (m > 0.) { vec3 paper = vec3(.80,.775,.69) * (.95 + .06 * vn(p * 170.)) * (.93 + .10 * vn(p * 2.4 + seed)); paper *= 1. - .22 * V0.w * smoothstep(.55, .85, vn(p * 6. + 30.) * .7 + vn(p * 24.) * .3) * smoothstep(-.10, 0., d); paper = mix(paper, vec3(.09,.085,.08), on_(abs(d + .015) - .0012, aa) * .85); c = mix(c, paper, m); lean = mix(lean, rub_(p, 5.) * .06 + rub_(p, 220.) * .05, m); hh = mix(hh, .0012, m); } }
  float rub = V0.w * smoothstep(-.020, -.002, sd) * smoothstep(.45, .75, vn(p * 24. + 5.) * .6 + vn(p * 90.) * .4); c = mix(c, vec3(.30,.29,.28), rub * .7);
  o0 = vec4(normalize(vec3(lean, 1.)).xy, 0., 0.); o1 = vec4(enc(c), 0.); o2 = vec4(0., 0., rim_(sd), lay(hh));
}`;

// The inside of the wrapper: one ink, a frame with a strip of printing dots, the folds, a little sugar powder.
const insert = `${rear}${three}
void main(){
  vec2 p = uv; float aa = fwidth(p.x), sd = out_(p);
  if (sd > aa * 3.) { o0 = o1 = vec4(0.); o2 = vec4(0., 0., rim_(sd), 0.); return; }
  vec3 paper = vec3(.90,.895,.875) * (.975 + .04 * vn(p * 200.)) * (.97 + .05 * vn(p * 4. + seed)), c = paper, ink = V0.z < .5 ? vec3(.80,.40,.01) : V0.z < 1.5 ? vec3(.72,.045,.03) : clamp(cA, .02, .8);
  const vec2 Z = vec2(.396, .558); float win = box(p, Z, .003), frame = min(abs(win) - .0034, abs(win + .0115) - .0014), print = on_(frame, aa);
  // The tint thins out towards the middle of the sheet.
  float K = 62.; vec2 q = mat2(.7071, -.7071, .7071, .7071) * p * K, f = fract(q) - .5; float v = max(smoothstep(.45, .575, p.y), smoothstep(-.485, -.575, p.y)) * .36, r = sqrt(v / 3.1416), w = fwidth(q.x) + .02; if (win < -.0155) print = max(print, smoothstep(r + w, r - w, length(f)) * step(.004, v) * .85);
  print *= .86 + .14 * vn(p * 220.); c *= mix(vec3(1.), ink, print * .92);
  float k = V0.w, y1 = p.y - .2 + (vn(vec2(-p.x * 20., 1.)) - .5) * .003, y2 = p.y + .2 + (vn(vec2(-p.x * 20., 5.)) - .5) * .003, near = min(abs(y1), abs(y2)); c *= 1. - .20 * k * smoothstep(.010, 0., near); c *= 1. - .05 * k * smoothstep(.05, 0., near);
  float dust = smoothstep(.62, .80, vn(p * 34. + seed) * .6 + vn(p * 90.) * .4) * smoothstep(.35, .7, vn(p * 3. + seed)); c = mix(c, vec3(.95,.93,.92), dust * .35);
  vec2 lean = -vec2(rub_(p + seed, 4.).x * .20 + p.x * .10, (p.y > .2 ? .10 : p.y < -.2 ? -.13 : 0.) * k + rub_(p, 3.4).y * .16 + (y1 * exp(-sq(y1 / .010)) + y2 * exp(-sq(y2 / .010))) * 46. * k) + rub_(p, 34.) * .03 * k;
  o0 = vec4(normalize(vec3(lean, 1.)).xy, 0., 0.); o1 = vec4(enc(c), 0.); o2 = vec4(0., 0., rim_(sd), 0.);
}`;

// The solder side: the tracks again, seen from behind and quieter, rows of soldered pins, and a field in white print.
const board = `${rear}${three}
void main(){
  vec2 p = uv; float aa = fwidth(p.x), sd = out_(p); vec3 au = V0.y < .5 ? vec3(1.,.74,.33) : vec3(.84,.86,.90), bare = vec3(.42,.38,.20); vec2 hq = abs(p) - vec2(.452, .552); float hole = length(hq) - .0165;
  if (sd > aa * 3.) { o0 = o1 = vec4(0.); o2 = vec4(0., 0., rim_(sd), 0.); return; }
  vec2 fuv = vec2(.5 - p.x, .5 - p.y / 1.2), e = vec2(max(.0009, aa * .6), 0.); const vec2 F = vec2(.404, .504); float d = box(p, F, .016), quiet = mix(1., .38, smoothstep(.006, -.006, d)), tr = texture(field, fuv).r * quiet; vec2 gt = vec2(texture(field, fuv - e).r - texture(field, fuv + e).r, texture(field, fuv - e.yx * .833).r - texture(field, fuv + e.yx * .833).r) * quiet;
  vec3 varnish = V0.x < .5 ? (isDark > .5 ? mix(cPaper, cA, .16) : mix(cInk, cA, .55) * .75) : V0.x < 1.5 ? vec3(.010,.115,.050) : V0.x < 2.5 ? vec3(.012,.013,.016) : vec3(.010,.045,.200); varnish += .006; varnish *= min(1., .085 / max(1e-3, dot(varnish, vec3(.25,.65,.1))));
  vec3 c = mix(varnish, varnish * 2.1 + vec3(.055,.040,.015), tr); vec2 n = -gt * .55 + rub_(p, 150.) * .016; float sort = 0.;
  c = mix(c, vec3(.86,.87,.84) * (.94 + .06 * vn(p * 260.)), on_(abs(d) - .0016, aa) * step(.03, min(abs(p.x) , 1.)));
  // Two rows of pins above and below, one at each side: a ring of metal, a drop of solder, the cut wire in it.
  vec2 a = abs(p), s = vec2(.0445); vec2 at_ = vec2(9.); if (a.y > .520 && a.x < .40) at_ = vec2((floor(p.x / s.x) + .5) * s.x, sign(p.y) * .5545); else if (a.x > .420 && a.y < .49) at_ = vec2(sign(p.x) * .4545, (floor(p.y / s.y) + .5) * s.y);
  if (at_.x < 8. && h1(at_ * 9. + seed) > .16) { vec2 q = p - at_; float l = length(q), square = h1(at_ + seed) > .93 ? max(abs(q.x), abs(q.y)) : l, m = on_(square - .0150, aa); if (m > 0.) { float drop = smoothstep(.0118, .0100, l); c = mix(c, mix(au, vec3(.74,.76,.79), drop), m); n = mix(rub_(p, 220.) * .12, q / .0118 * .95 * (1. - smoothstep(.0045, .0030, l)) + rub_(p, 90.) * .10, drop); if (l < .0026) c = vec3(.45,.40,.34); sort = m > .5 ? .334 : 0.; } else c *= 1. - .3 * on_(square - .0175, aa); }
  float rim = -box(p, vec2(.5, .6), .03); if (rim < .0065) { c = bare * (.85 + .3 * vn(p * 300.)); n = vec2(0.); sort = 1.; if (rim < .003) n = rise_(p) * .5; }
  if (hole < .0150) { c = au; vec2 k = normalize(hq * sign(p) + 1e-5); n = k * (smoothstep(.0045, 0., hole) * -.7 + smoothstep(.0105, .015, hole) * .4) + rub_(p, 220.) * .10; sort = .334; }
  o0 = vec4(normalize(vec3(n, 1.)).xy, 0., 0.); o1 = vec4(enc(c), sort); o2 = vec4(0., 0., rim_(sd), 0.);
}`;

// The other side of the wall. Somebody has rolled a rectangle of plain paint over what was written there.
const graffiti = `${rear}${three}${masonry}${brickwork}float back_(vec2 p){ return cut(vec2(-p.x, p.y)); }
void main(){
  vec2 p = uv, m = vec2(-p.x, p.y); float aa = fwidth(p.x), sd = cut(m);
  if (sd > aa * 3.) { o0 = o1 = vec4(0.); o2 = vec4(0., 0., rim_(sd), lay(0.)); return; }
  float d, d2; vec2 id, i2, e = vec2(.0013, 0.); float h = face_(m, d, id); vec2 g = vec2(face_(m - e.xy, d2, i2) - face_(m + e.xy, d2, i2), face_(m + e.yx, d2, i2) - face_(m - e.yx, d2, i2)) / .0026;
  float fine_ = vn(p * 420.) * .55 + h1(floor(p * 760.)) * .45, big = fbm(p * 5. + seed + 3.), joint = V0.x > 1.5 ? 0. : smoothstep(.0012, -.0012, d), rim = smoothstep(.0005, .0045, -sd), worn = smoothstep(-.0125, -.0035, sd + (vn(m * 64. + 3.) - .5) * .016);
  vec3 lime = vec3(.40,.375,.335) * (.72 + .5 * fine_), stone = mix(vec3(.30,.29,.275), vec3(.40,.39,.365), fbm(p * vec2(7., 4.) + seed)) * (.80 + .30 * fine_), wall_ = V0.x > 1.5 ? stone : mix(clay_(id) * (.72 + .5 * fbm(p * vec2(34., 60.) + id * 7.)) * (.82 + .34 * fine_), lime, joint); wall_ *= .80 + .34 * big;
  if (V0.x > 1.5) { vec2 who; float peb = gravel(m * 62., who); wall_ = mix(wall_, mix(vec3(.36,.35,.33) * (.7 + .5 * fine_), pebble(who) * 1.1, smoothstep(.05, -.05, peb)), worn); } else wall_ = mix(wall_, mix(clay_(id) * 1.3 * (.62 + .66 * fine_), lime, joint), worn);
  // A roller leaves straight passes with ragged ends and thin places.
  float pass_ = floor((p.x + .5) / .118), end = (h1(vec2(pass_, step(0., p.y)) + seed) - .5) * .030, k = max(abs(p.x) - .420 + (vn(vec2(p.y * 30., 3. + step(0., p.x))) - .5) * .010, abs(p.y) - .508 + end + (vn(vec2(p.x * 120., 7.)) - .5) * .016), dry = vn(p * vec2(160., 46.)) * .6 + fine_ * .4;
  float a = smoothstep(.004, -.004, k) * mix(1., smoothstep(.18, .42, dry), smoothstep(-.055, .0, k)) * (1. - worn) * (1. - .22 * joint * step(.55, fine_)); vec3 buff = isDark > .5 ? mix(cPaper, vec3(.030,.031,.034), .5) + .012 : mix(cPaper, vec3(.55,.54,.52), .30) * .88; buff *= .95 + .07 * fine_; buff *= 1. + .05 * smoothstep(.46, .5, abs(fract((p.x + .5) / .118) - .5)); buff *= 1. - .12 * joint;
  vec3 c = mix(wall_, buff, a); c *= 1. - mix(.42, .20, a) * smoothstep(-.004, -.0105, h);
  vec2 gs = vec2(back_(p + e.xy) - back_(p - e.xy), back_(p + e.yx) - back_(p - e.yx)) / .0026; vec3 n = normalize(vec3(-g * mix(.62, .42, a) + rub_(p, 230.) * mix(.42 + .5 * worn, .20, a) + gs * smoothstep(-.011, 0., sd) * .7, 1.));
  o0 = vec4(n.xy, 0., 0.); o1 = vec4(enc(c), 0.); o2 = vec4(a * .6, 0., rim_(sd), lay(h * rim));
}`;

// The steel box behind the sign. The gas burns on the other side, and its light comes out of the slots.
const neon = `${rear}${three}
void main(){
  vec2 p = uv; float aa = fwidth(p.x), sd = out_(p);
  if (sd > aa * 3.) { o0 = o1 = vec4(0.); o2 = vec4(0., 0., rim_(sd), 0.); return; }
  float old = vn(p * 7. + seed + 4.) * .5 + vn(p * 19. + seed) * .3 + vn(p * 53.) * .2; vec3 gas = V0.yzw, other = V1.rgb, c = (V1.rgb * .018 + V0.yzw * .006 + vec3(.017,.017,.020)) * (.85 + .35 * old); vec2 lean = rub_(p, 330.) * .10 + rub_(p, 5.) * .04 + rise_(p) * smoothstep(-.009, 0., sd) * .9; float wet = .10;
  // A pressed step: the middle lies a little lower.
  const vec2 F = vec2(.418, .478); float d = box(p, F, .030); lean -= boxs(p, F, .030) * exp(-sq(d / .0045)) * .55; c *= 1. - .30 * exp(-sq(d / .0040));
  // Louvers above and below, with the light of both gases behind them.
  vec2 q = vec2(p.x, abs(p.y) - .5365); float x = clamp(floor(q.x / .052 + .5), -7., 7.) * .052; vec2 z = vec2(q.x - x, q.y); z.x -= z.y * .35; float s = box(z, vec2(.0135, .0225), .006), in_ = on_(s, aa); vec3 lamp = mix(gas, other, smoothstep(-.30, .30, p.x * sign(p.y)));
  float up = smoothstep(-.0225, .0225, z.y); c += lamp * .085 * exp(-max(s, 0.) / .016) * (1. - in_); c = mix(c, (lamp * (.55 + 1.5 * up * up) + .03 * up), in_); lean = mix(lean, vec2(0.), in_); lean.y += .5 * exp(-sq(s / .0030)) * (1. - in_);
  for (int i = 0; i < 6; i++) { vec2 at_ = vec2(i % 2 == 0 ? -.4585 : .4585, i < 2 ? .5585 : i < 4 ? 0. : -.5585), l; float sh, a = screw(p, at_, .0130, aa, l, sh); if (a > 0.) { c = mix(c, vec3(.16,.155,.15) * sh, a); lean = l; } }
  o0 = vec4(normalize(vec3(lean, 1.)).xy, 0., 0.); o1 = vec4(enc(c), 0.); o2 = vec4(wet, 0., rim_(sd), 0.);
}`;

export const BACKS: Record<Style, Back> = {
  engraving: { bake: engraving, from: ['field'] },
  foil: { bake: foil },
  patch: { bake: patch },
  enamel: { bake: enamel },
  tile: { bake: tile },
  pearl: { bake: pearl },
  water: { bake: water, from: ['field'] },
  receipt: { bake: receipt },
  glass: { bake: glass, from: ['grid'] },
  screen: { bake: screen },
  insert: { bake: insert },
  board: { bake: board, from: ['field'] },
  graffiti: { bake: graffiti },
  neon: { bake: neon },
};
