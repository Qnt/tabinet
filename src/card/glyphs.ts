// Small pictures for the choices in the menu, so that a shape is picked by its look and not by its name.
const line = (d: string) => `<path d="${d}"/>`,
  solid = (d: string) => `<path class="solid" d="${d}"/>`,
  dot = (x: number, y: number, r: number, more = '') => `<circle cx="${x}" cy="${y}" r="${r}"${more}/>`,
  card = '<rect x="4" y="3" width="12" height="14" rx="1.5"/>';
const petals = (n: number, d: string, turn = 0) =>
  Array.from({ length: n }, (_, i) => `<path d="${d}" transform="rotate(${turn + (i * 360) / n} 10 10)"/>`).join('');
// The line around a color keeps it in sight on any ground.
const ink = (fill: string) => dot(10, 10, 6, ` style="fill:${fill};stroke-width:1"`),
  site = dot(10, 10, 6) + solid('M10 4a6 6 0 0 1 0 12z'),
  photo = '<rect x="4" y="3" width="12" height="14" rx="1"/>',
  none = dot(10, 10, 6) + line('m5.800 14.200 8.400-8.400');
const G: Record<string, Record<string, string>> = {
  car: {
    coupe:
      line('M4.400 13.500H2.200v-2.300l4.300-.8 3-2.400h4l3.300 2.700 1 .8v2h-2.200M7.600 13.500h4.800') +
      dot(6, 13.5, 1.6) +
      dot(14, 13.5, 1.6),
    sedan:
      line('M4.400 13.500H2.200v-3l2.800-.7 2-3h6l2 3 2.800.7v3h-2.200M7.600 13.500h4.800') +
      dot(6, 13.5, 1.6) +
      dot(14, 13.5, 1.6),
    jeep:
      line('M4.400 13.500H2.500V9.500h2.200V5.500h11.800v8h-.9M7.600 13.500h4.800M4.700 9.500h11.800M10.500 5.500v4') +
      dot(6, 13.5, 1.6) +
      dot(14, 13.5, 1.6),
  },
  sign: { yellow: ink('#f0dc1c'), red: ink('#e2332b'), site },
  varnish: {
    site,
    green: ink('#2f7d4f'),
    black: ink('#111'),
    blue: ink('#2f55b5'),
  },
  time: {
    day: dot(10, 10, 3.2) + petals(8, 'M10 4.500V2.500'),
    dawn: line('M2.500 14h15M5 17h10M6 14a4 4 0 0 1 8 0M10 7V5M4.700 9.200 3.400 7.900M15.300 9.200l1.300-1.300'),
    night: line('M15.800 12.200A6.500 6.500 0 1 1 8.200 4a5.200 5.200 0 0 0 7.600 8.200z'),
  },
  paint: { site, indigo: ink('#4256a8'), sepia: ink('#9a6a43'), green: ink('#5d9468') },
  light: { green: ink('#5fe08a'), amber: ink('#ffb547'), white: ink('#f1f1ea'), site },
  caption: {
    name: photo + line('M6.800 14.300h6.400'),
    address: photo + line('M6.800 12h6.400M6.800 14.600h3.600'),
    off: photo,
  },
  accent: {
    marker: '<path d="M4 7h12M4 13h7" style="stroke-width:3.600;opacity:.9"/>',
    edge: '<path d="M4 3v14M16 3v14" style="stroke-width:3"/>' + line('M8 7h4M8 10h4M8 13h4'),
    off: none,
  },
  print: { black: ink('#111'), blue: ink('#5b74e8'), site },
  body: { bone: ink('#e4dac0'), grey: ink('#9b9d9c'), black: ink('#111'), site },
  bond: {
    grid: line('M3 3h14v14H3zM10 3v14M3 10h14'),
    shift: line('M3 3h14v14H3zM3 7.700h14M3 12.300h14M10 3v4.700M6.500 7.700v4.600M13.500 7.700v4.600M10 12.300V17'),
  },
  view: {
    terrain: line('M2.500 15.500 7 8l2.500 3.500L13 5.500l4.500 10M2.500 12 5 9M15.500 9l2 3.500'),
    plan: line('M3 3h14v14H3zM3 9h5M11 9h6M10 17v-4M10 3v3'),
    table: line('M3 5h4M10 5h7M3 10h4M10 10h7M3 15h4M10 15h7'),
  },
  layout: {
    strip: card + line('M6.8 14h4'),
    halves: card + line('M6.8 6h4'),
    centre: card + line('M7.5 10h5'),
    full: card + solid('M6 5h8v10H6z'),
  },
  lines: {
    rings: dot(10, 10, 7) + dot(10, 10, 4) + dot(10, 10, 1),
    waves: line(
      'M2.5 6q1.9-2.6 3.75 0t3.75 0 3.75 0 3.75 0M2.5 10.5q1.9-2.6 3.75 0t3.75 0 3.75 0 3.75 0M2.5 15q1.9-2.6 3.75 0t3.75 0 3.75 0 3.75 0',
    ),
    hatch: line('M3 9 9 3M3 13 13 3M3 17 17 3M7 17 17 7M11 17l6-6'),
  },
  inks: { two: dot(7.6, 10, 4.6) + dot(12.4, 10, 4.6), one: dot(10, 10, 5) },
  pattern: {
    arc: line('M3 10a7 7 0 0 1 7-7M10 17a7 7 0 0 1 7-7M3 17a7 7 0 0 1 7-7M10 10a7 7 0 0 1 7-7'),
    scale: line(
      'M3 6a3.5 3.5 0 0 0 7 0 3.5 3.5 0 0 0 7 0M-.5 11.5M3 13.5a3.5 3.5 0 0 0 7 0 3.5 3.5 0 0 0 7 0M6.5 9.6V11M13.5 9.6V11',
    ),
    square: line('M3 3h14v14H3zM10 3v14M3 10h14'),
    hex: line('M10 2.8 16.2 6.4v7.2L10 17.2l-6.2-3.6V6.4z'),
    finger:
      '<rect x="3" y="3" width="3.6" height="14" rx="1.8"/><rect x="8.2" y="3" width="3.6" height="14" rx="1.8"/><rect x="13.4" y="3" width="3.6" height="14" rx="1.8"/>',
    cloud: line('M2.5 7q1.900-3 3.750 0t3.750 0 3.750 0 3.750 0M2.5 13q1.900-3 3.750 0t3.750 0 3.750 0 3.750 0'),
    ribs: line('M4 3v14M8 3v14M12 3v14M16 3v14'),
    diamond: line('M3 10 10 3l7 7-7 7zM6.500 6.500l7 7M13.500 6.500l-7 7'),
    lens: '<rect x="3" y="3" width="14" height="14" rx="2"/>' + dot(10, 10, 4.5),
  },
  border: {
    rhomb: line('M10 3.5 16.5 10 10 16.5 3.5 10z'),
    cross: line('m4.5 4.5 11 11M15.500 4.500l-11 11'),
    slant: line('M3 14 8 6M7.500 14l5-8M12 14l5-8'),
  },
  weave: {
    zigzag: line('M2.5 8.500 6.250 4.500 10 8.500l3.750-4 3.750 4M2.500 15l3.750-4L10 15l3.750-4 3.750 4'),
    stripe: line('M3 5h14M3 10h14M3 15h14'),
    check: solid(
      'M3 3h4.700v4.700H3zM12.300 3H17v4.700h-4.700zM7.700 7.700h4.600v4.600H7.700zM3 12.300h4.700V17H3zM12.300 12.300H17V17h-4.700z',
    ),
  },
  frame: {
    deco: line('M7 3h6v2h2v2h2v6h-2v2h-2v2H7v-2H5v-2H3V7h2V5h2z'),
    round: line('M7 3h6a4 4 0 0 1 4 4v6a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4z'),
    off: line('M4 4l12 12M16 4 4 16'),
  },
  back: {
    ribs: line('M3 4h14v12H3zM6.500 4v12M10 4v12M13.500 4v12'),
    tiles: line('M3 4h14v12H3zM10 4v12M3 10h14'),
    enamel:
      line('M3 4h14v12H3z') + dot(5.5, 6.5, 0.7) + dot(14.5, 6.5, 0.7) + dot(5.5, 13.5, 0.7) + dot(14.5, 13.5, 0.7),
  },
  wall: {
    brick: line('M3 4h14v12H3zM3 8h14M3 12h14M10 4v4M6.500 8v4M13.500 8v4M10 12v4'),
    paint: solid('M3 4h14v4H3z') + line('M3 4h14v12H3zM3 12h14M6.500 8v4M13.500 8v4M10 12v4'),
    concrete:
      line('M3 4h14v12H3zM3 10h14') + dot(6.5, 7, 0.6) + dot(13.5, 7, 0.6) + dot(6.5, 13, 0.6) + dot(13.5, 13, 0.6),
  },
  metal: {
    gold: ink('#e3b94f'),
    silver: ink('#ccd2d8'),
    copper: ink('#cf7f52'),
  },
};
export const glyph = (key: string, value: string) =>
  G[key]?.[value] ? `<svg viewBox="0 0 20 20" aria-hidden="true">${G[key][value]}</svg>` : '';
