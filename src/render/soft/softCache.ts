import { softDensity } from './softKit';

/** The most pictures kept at once; the least recently used go first. */
export const SOFT_CACHE_MAX = 256;

type Factory = (w: number, h: number) => HTMLCanvasElement | undefined;

const realCanvas: Factory = (w, h) => {
  if (typeof document === 'undefined') return undefined;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};

let make: Factory = realCanvas;
// Map keeps insertion order: the first key is the least recently used.
const cache = new Map<string, HTMLCanvasElement>();

/** Frees a dropped picture's backing store right away. */
function release(c: HTMLCanvasElement | undefined): void {
  if (!c) return;
  c.width = 0;
  c.height = 0;
}

/** Tests only: swap how backing canvases are made (jsdom has no 2D context). Undefined restores the real one. */
export function setCanvasFactory(factory: Factory | undefined): void {
  make = factory ?? realCanvas;
  cache.clear();
}

/**
 * A picture painted once and kept: `w` × `h` world pixels, backed at `density` pixels each, so blitting it at that
 * density never scales it. `paint` gets a context already scaled by density, with smoothing on. Undefined when no 2D
 * context is available.
 */
export function picture(
  key: string,
  w: number,
  h: number,
  paint: (g: CanvasRenderingContext2D) => void,
  density: number = softDensity(),
): HTMLCanvasElement | undefined {
  const k = `${key}@${density}`;
  const hit = cache.get(k);
  if (hit) {
    cache.delete(k);
    cache.set(k, hit);
    return hit;
  }
  // Whole device pixels, so a blit at (backing size / density) never rescales.
  const canvas = make(Math.ceil(w * density), Math.ceil(h * density));
  const g = canvas?.getContext('2d');
  if (!canvas || !g) return undefined;
  g.scale(density, density);
  g.imageSmoothingEnabled = true;
  paint(g);
  cache.set(k, canvas);
  if (cache.size > SOFT_CACHE_MAX) {
    const oldest = cache.keys().next().value as string;
    release(cache.get(oldest));
    cache.delete(oldest);
  }
  return canvas;
}

/**
 * Blits the picture at (x, y), snapped to a device pixel. Without a picture (no 2D context to make one), paints
 * straight onto `ctx` at that spot instead.
 */
export function drawPicture(
  ctx: CanvasRenderingContext2D,
  key: string,
  w: number,
  h: number,
  x: number,
  y: number,
  paint: (g: CanvasRenderingContext2D) => void,
): void {
  const d = softDensity();
  const pic = picture(key, w, h, paint, d);
  if (pic) {
    ctx.drawImage(pic, Math.round(x * d) / d, Math.round(y * d) / d, pic.width / d, pic.height / d);
    return;
  }
  ctx.save();
  ctx.translate(x, y);
  paint(ctx);
  ctx.restore();
}

/** Forgets the pictures whose key starts with `prefix`, or all of them. */
export function clearPictures(prefix?: string): void {
  for (const k of [...cache.keys()]) {
    if (prefix !== undefined && !k.startsWith(prefix)) continue;
    release(cache.get(k));
    cache.delete(k);
  }
}

export function pictureCount(): number {
  return cache.size;
}
