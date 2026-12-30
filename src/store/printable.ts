// Two printable characters carry 13 bits (91² >= 8192). Exclude JSON escapes.
// One leading digit stores the padding so every chunk can be decoded independently.
const alphabet = Array.from({ length: 94 }, (_, i) => String.fromCharCode(i + 33))
  .filter(c => c !== '<' && c !== '"' && c !== '\\')
  .join('');
export function printable(bytes: Uint8Array) {
  let out = '',
    bits = 0,
    value = 0;
  const pair = (n: number) => alphabet[Math.floor(n / 91)] + alphabet[n % 91];
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    if (bits >= 13) {
      bits -= 13;
      out += pair(value >>> bits);
      value &= (1 << bits) - 1;
    }
  }
  const padding = (13 - bits) % 13;
  if (bits) out += pair(value << padding);
  return alphabet[padding] + out;
}
export function parsePrintable(s: string) {
  const padding = alphabet.indexOf(s[0]);
  const length = (((s.length - 1) / 2) * 13 - padding) / 8;
  if (!(s.length % 2) || padding < 0 || padding > 12 || length < 0 || !Number.isInteger(length))
    throw Error('Invalid snapshot length');
  const bytes = new Uint8Array(length);
  let value = 0,
    bits = 0,
    index = 0;
  for (let i = 1; i < s.length; i += 2) {
    const a = alphabet.indexOf(s[i]),
      b = alphabet.indexOf(s[i + 1]),
      n = a * 91 + b;
    if (a < 0 || b < 0 || n >= 8192) throw Error('Invalid snapshot character');
    value = (value << 13) | n;
    bits += 13;
    while (bits >= 8 && index < length) {
      bits -= 8;
      bytes[index++] = value >>> bits;
      value &= (1 << bits) - 1;
    }
  }
  if (value !== 0) throw Error('Invalid snapshot padding');
  return bytes;
}
