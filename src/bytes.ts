/** A small picture as an address that holds it. */
export async function dataAddress(b: Blob, type = b.type) {
  let s = '';
  for (const v of new Uint8Array(await b.arrayBuffer())) s += String.fromCharCode(v);
  return `data:${type};base64,${btoa(s)}`;
}

/** The icon of a site, kept with the card, so the collection never has to ask the site for it. */
export async function readIcon(url: string | undefined): Promise<string> {
  try {
    if (!url) return '';
    if (url.startsWith('data:image/')) return url.length < 90_000 ? url : '';
    const r = await fetch(url, { credentials: 'omit' }),
      b = await r.blob();
    if (!r.ok || !b.type.startsWith('image/') || b.size > 65_000) return '';
    return await dataAddress(b);
  } catch {
    return ''; // the site keeps its icon on another server that does not share it
  }
}

/** Older Chrome versions have no native base64 decoder. */
export function decodeBase64(data: string) {
  const native = (Uint8Array as { fromBase64?: (s: string) => Uint8Array<ArrayBuffer> }).fromBase64;
  if (native) return native(data);
  const raw = atob(data),
    bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}
