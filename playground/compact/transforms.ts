// Reversible transforms on the existing v3 wire format. The flags are in the header,
// so the benchmark charges the dictionary, epoch and format markers to each variant.
const timeKeys = ['made', 'changed', 'noted', 'renamed', 'pinnedAt'];
type Row = Record<string, unknown>;
interface Header {
  cards: Row[];
  groups: Row[];
  counts: number[][];
  epoch?: number;
  palette?: number[];
  delta?: boolean;
}
const dates = 1,
  colors = 2,
  geometry = 4;
const utf8 = new TextEncoder();
const json = (x: unknown) => utf8.encode(JSON.stringify(x));

function timestamps(h: Header, writing: boolean) {
  const records = [...h.cards, ...h.groups];
  const epoch = writing ? Math.min(...records.map(r => Number(r.made))) : h.epoch;
  if (epoch === undefined || !Number.isSafeInteger(epoch)) return;
  for (const r of records)
    for (const k of timeKeys) {
      const value = r[k];
      if (typeof value !== 'number') continue;
      const next = writing ? value - epoch : value + epoch;
      if (!Number.isSafeInteger(next) || !Object.is(writing ? next + epoch : next - epoch, value))
        throw Error('Inexact date');
      r[k] = next;
    }
  if (writing) h.epoch = epoch;
  else delete h.epoch;
}

// A block's position and dimensions are four separate 16-bit columns. Reset at every
// page boundary and treat the escape value like any other word, preserving its literal.
function differences(bytes: Uint8Array, sizes: number[], writing: boolean) {
  const n = bytes.length / 2;
  let i = 0;
  for (const count of sizes) {
    let previous = 0;
    for (let j = 0; j < count; j++, i++) {
      const word = bytes[i] | (bytes[n + i] << 8);
      const delta = ((word - previous) << 16) >> 16;
      const result = writing ? (delta << 1) ^ (delta >> 15) : (previous + ((word >>> 1) ^ -(word & 1))) & 65535;
      previous = writing ? word : result;
      bytes[i] = result;
      bytes[n + i] = result >> 8;
    }
  }
}

const rgb = (v: Uint8Array, i: number) => (v[i] << 16) | (v[i + 1] << 8) | v[i + 2];
function dictionary(columns: Uint8Array[]) {
  const counts = new Map<number, number>();
  for (const col of columns)
    for (let i = 0; i < col.length; i += 3) {
      const code = rgb(col, i);
      counts.set(code, (counts.get(code) ?? 0) + 1);
    }
  // The top 255 repeated values get a one-byte code. 255 escapes to the full RGB.
  return [...counts]
    .filter(([, n]) => n >= 4)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 255)
    .map(([c]) => c);
}
function indexed(col: Uint8Array, indices: Map<number, number>) {
  const out: number[] = [];
  for (let i = 0; i < col.length; i += 3) {
    const code = indices.get(rgb(col, i));
    if (code === undefined) out.push(255, col[i], col[i + 1], col[i + 2]);
    else out.push(code);
  }
  return Uint8Array.from(out);
}

export function transform(input: Uint8Array, flags: number, writing = true) {
  const headerSize = new DataView(input.buffer, input.byteOffset).getUint32(0, true);
  let offset = headerSize + 4;
  const header: Header = JSON.parse(new TextDecoder().decode(input.subarray(4, offset)));
  if (writing ? flags & dates : header.epoch !== undefined) timestamps(header, writing);
  if (writing && flags & geometry) header.delta = true;
  const parts: Uint8Array[] = [];
  const colorParts: number[] = [];
  const sizes = [0, 0, 0, 0];
  // v3 column widths. C marks RGB, D marks a coordinate.
  ['1DDDDC1', '22C', 'C2', 'C2'].forEach((layout, t) => {
    const counts = header.counts[t],
      n = counts.reduce((sum, c) => sum + Math.max(0, c), 0);
    for (const type of layout) {
      let col: Uint8Array;
      if (type === 'C' && !writing && header.palette) {
        col = new Uint8Array(3 * n);
        for (let i = 0; i < n; i++) {
          const index = input[offset++];
          const code = index === 255 ? rgb(input, offset) : header.palette[index];
          if (code === undefined) throw Error('Invalid palette index');
          if (index === 255) offset += 3;
          col[3 * i] = code >> 16;
          col[3 * i + 1] = code >> 8;
          col[3 * i + 2] = code;
        }
      } else {
        const length = n * (type === 'C' ? 3 : type === 'D' ? 2 : Number(type));
        col = input.slice(offset, offset + length);
        offset += length;
        if (type === 'D' && header.delta) differences(col, counts, writing);
      }
      if (type === 'C') colorParts.push(parts.length);
      parts.push(col);
      sizes[t] += col.length;
    }
  });
  if (offset !== input.length) throw Error('Unexpected payload length');
  if (writing && flags & colors) {
    header.palette = dictionary(colorParts.map(i => parts[i]));
    const indices = new Map(header.palette.map((c, i) => [c, i]));
    colorParts.forEach((i, t) => {
      const encoded = indexed(parts[i], indices);
      sizes[t] += encoded.length - parts[i].length;
      parts[i] = encoded;
    });
  }
  if (!writing) {
    delete header.palette;
    delete header.delta;
  }
  const text = json(header);
  const result = new Uint8Array(4 + text.length + sizes.reduce((a, b) => a + b, 0));
  new DataView(result.buffer).setUint32(0, text.length, true);
  result.set(text, 4);
  let pos = 4 + text.length;
  for (const part of parts) {
    result.set(part, pos);
    pos += part.length;
  }
  return { result, sizes, header };
}

// Assign each JSON property its key, colon, value and a comma. Braces, delimiters,
// counts, dictionary and permutation stay in the remainder.
export function breakdown({ result, sizes, header }: ReturnType<typeof transform>) {
  const fields = { titles: 0, times: 0, design: 0, notes: 0, portrait: 0 };
  for (const card of header.cards) {
    for (const [k, v] of Object.entries(card)) {
      const cost = json({ [k]: v }).length - 1;
      if (timeKeys.includes(k)) fields.times += cost;
      else if (['page', 'title', 'site', 'called', 'sameUrl'].includes(k)) fields.titles += cost;
      else if (['card', 'pins', 'v'].includes(k)) fields.design += cost;
      else if (k === 'portrait') fields.portrait += cost;
      else if (k === 'note') fields.notes += cost;
    }
  }
  const [blocks, strips, css, pix] = sizes;
  const data = { blocks, strips, palettes: css + pix, ...fields };
  return { ...data, other: result.length - Object.values(data).reduce((a, b) => a + b, 0) };
}
