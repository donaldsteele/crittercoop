const encoder = new TextEncoder();

/** FNV-1a over parts; strings as UTF-8, numbers as 4 LE u32 bytes, bytes raw, 0xFF between parts. */
export function hash32(...parts: (string | number | Uint8Array)[]): number {
  let h = 0x811c9dc5;
  const feed = (byte: number): void => {
    h ^= byte;
    h = Math.imul(h, 0x01000193) >>> 0;
  };
  parts.forEach((part, i) => {
    if (i > 0) feed(0xff);
    if (typeof part === 'string') {
      for (const byte of encoder.encode(part)) feed(byte);
    } else if (typeof part === 'number') {
      const n = part >>> 0;
      feed(n & 0xff);
      feed((n >>> 8) & 0xff);
      feed((n >>> 16) & 0xff);
      feed((n >>> 24) & 0xff);
    } else {
      for (const byte of part) feed(byte);
    }
  });
  return h >>> 0;
}

export function bytesToHex(b: Uint8Array): string {
  let s = '';
  for (const byte of b) s += byte.toString(16).padStart(2, '0');
  return s;
}

export function hexToBytes(hex: string): Uint8Array {
  if (hex.length % 2 !== 0 || /[^0-9a-fA-F]/.test(hex)) throw new Error('invalid hex');
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}
