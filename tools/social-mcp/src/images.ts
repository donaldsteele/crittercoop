import { readFileSync, realpathSync } from 'node:fs';
import { dirname, extname, resolve, sep } from 'node:path';
import { credentialsPath } from './credentials.ts';
import type { ImageInput } from './limits.ts';

export interface LoadedImage extends ImageInput {
  bytes: Buffer;
  mime: string;
}

const EXTS = ['.png', '.jpg', '.jpeg', '.gif', '.webp'];

export function sniffMime(b: Buffer): string | null {
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 6 && /^GIF8[79]a$/.test(b.subarray(0, 6).toString('latin1'))) return 'image/gif';
  if (b.length >= 12 && b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  return null;
}

function real(p: string): string {
  try {
    return realpathSync(p);
  } catch {
    return resolve(p);
  }
}

/** Checks that need only the path (never reads the file). */
export function pathProblem(path: string): string | null {
  const p = real(path);
  const cpath = real(credentialsPath());
  const cdir = dirname(cpath);
  if (p === cpath || p === cdir || p.startsWith(cdir + sep)) return `image path ${path} is the credentials file or inside its folder`;
  if (!EXTS.includes(extname(path).toLowerCase())) return `image ${path} must be .png, .jpg, .jpeg, .gif or .webp`;
  return null;
}

export function bytesProblem(path: string, bytes: Buffer): string | null {
  const mime = sniffMime(bytes);
  if (!mime) return `image ${path} is not a real PNG, JPEG, GIF or WebP file`;
  return null;
}

export function loadImages(images: ImageInput[]): LoadedImage[] {
  return images.map((i) => {
    const prob = pathProblem(i.path);
    if (prob) throw new Error(prob);
    const bytes = readFileSync(i.path);
    return { path: i.path, alt: i.alt, bytes, mime: sniffMime(bytes) ?? 'application/octet-stream' };
  });
}

/** Width and height from the file header, or null if unknown. */
export function imageSize(b: Buffer): { width: number; height: number } | null {
  try {
    const mime = sniffMime(b);
    if (mime === 'image/png' && b.length >= 24) return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
    if (mime === 'image/gif' && b.length >= 10) return { width: b.readUInt16LE(6), height: b.readUInt16LE(8) };
    if (mime === 'image/jpeg') {
      let i = 2;
      while (i + 9 < b.length) {
        if (b[i] !== 0xff) return null;
        const m = b[i + 1];
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) };
        i += 2 + b.readUInt16BE(i + 2);
      }
      return null;
    }
    if (mime === 'image/webp' && b.length >= 30) {
      const kind = b.subarray(12, 16).toString('latin1');
      if (kind === 'VP8X') return { width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) };
      if (kind === 'VP8L') {
        const v = b.readUInt32LE(21);
        return { width: (v & 0x3fff) + 1, height: ((v >> 14) & 0x3fff) + 1 };
      }
      if (kind === 'VP8 ') return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
    }
  } catch {
    /* fall through */
  }
  return null;
}
