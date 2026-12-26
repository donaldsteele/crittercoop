import { SOFT_DENSITY_MAX, softDensity } from './softKit';

/**
 * Backing px per canvas px when nothing says otherwise: a canvas no PixelCanvas has recorded, and a soft PixelCanvas
 * before its laid-out width is known. Twice the layout, as the game's art has been drawn since v0.5.0.
 */
export const FALLBACK_DENSITY = 2;

const densities = new WeakMap<object, number>();

/** Records the backing px per canvas px of the canvas `ctx` draws on (PixelCanvas does, for each canvas). */
export function setCanvasDensity(ctx: object, density: number): void {
  densities.set(ctx, density);
}

/**
 * Backing px per canvas px of the canvas `ctx` draws on: what its PixelCanvas set, else `fallback` (FALLBACK_DENSITY,
 * 2). The default density of the pictures drawn on it.
 */
export function canvasDensity(ctx: object, fallback: number = FALLBACK_DENSITY): number {
  return densities.get(ctx) ?? fallback;
}

/**
 * The most pictures kept at once; the least recently used go first. Unlike the byte budget, this cap does not spare
 * the pictures the current frame has used: it is room for the busiest screen (300 stills, the world's pictures and the
 * icons) several times over, so no screen repaints its pictures every frame. The byte budget below is what bounds their
 * memory.
 */
export const SOFT_CACHE_MAX = 1024;

/**
 * The most bytes the pictures hold at once (each its backing width × height × 4): 48 MiB at density 2, scaled with the
 * square of the density cap. The least recently used go first, but never one the current frame has used.
 */
export const SOFT_CACHE_BYTES = 12 * 1024 * 1024 * SOFT_DENSITY_MAX ** 2;

/** How long a picture that could not be made (no 2D context: a phone short of memory) is not tried again, in ms. */
export const RETRY_MS = 2000;

/**
 * Half-painted pictures (pictureInSlices) kept at once. Starting another gives back the oldest that is no longer in use;
 * while every one is, the newcomer waits its turn.
 */
const PENDING_MAX = 2;

/**
 * How long a half-painted picture stays in use after it was last asked for, in ms. Its painter asks every frame (or,
 * painting ahead, every idle slice, from a task of its own), so one not asked for in this long was left behind.
 */
export const PENDING_IN_USE_MS = 500;

type Factory = (w: number, h: number) => HTMLCanvasElement | undefined;
type Paint = (g: CanvasRenderingContext2D) => void;

const realCanvas: Factory = (w, h) => {
  if (typeof document === 'undefined') return undefined;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};

interface Entry {
  canvas: HTMLCanvasElement;
  g: CanvasRenderingContext2D;
  bytes: number;
  /** The frame that last used it. */
  frame: number;
  /** Its `contextlost` listener: the picture went blank, so it is forgotten. */
  lost: () => void;
}

interface Pending {
  canvas: HTMLCanvasElement;
  g: CanvasRenderingContext2D;
  /** The next slice to paint. */
  next: number;
  /** The frame that last asked for it, and when (performance.now() ms). */
  frame: number;
  asked: number;
}

let make: Factory = realCanvas;
// Map keeps insertion order: the first key is the least recently used.
const cache = new Map<string, Entry>();
let bytes = 0;
/** How many kept pictures have been dropped (evicted, lost or cleared): a set found whole is whole while it is unchanged. */
let drops = 0;
/** When each picture that could not be made may be tried again (performance.now() ms). */
const failed = new Map<string, number>();
/** Pictures being painted a slice at a time, oldest first. */
const pending = new Map<string, Pending>();

// A frame is one browser frame: everything drawn until the next task. A browser runs every canvas's animation-frame
// callback of one frame in one task (with a turn of the microtask queue after each), so the canvases drawn in one
// frame share it and cannot push each other's pictures out. Work outside animation frames (an idle step, a hidden tab,
// a test) is a frame of its own each task. The frame ends on a message posted to itself, which runs as the next task
// and, unlike a timer, is not held back in a hidden tab; a timer where there is no MessageChannel.
let frame = 0;
let framing = false;
let channel: MessageChannel | undefined;
const endFrame = (): void => {
  framing = false;
};
function endFrameNextTask(): void {
  if (typeof MessageChannel === 'undefined') {
    setTimeout(endFrame, 0);
    return;
  }
  if (!channel) {
    channel = new MessageChannel();
    channel.port1.onmessage = endFrame;
    // Node (the tests) keeps running while a port listens; a browser has no unref and needs none
    (channel.port1 as { unref?: () => void }).unref?.();
  }
  channel.port2.postMessage(0);
}
function thisFrame(): number {
  if (!framing) {
    framing = true;
    frame++;
    endFrameNextTask();
  }
  return frame;
}

const clock = (): number => (typeof performance === 'undefined' ? Date.now() : performance.now());

/** Frees a dropped picture's backing store right away. */
function release(c: HTMLCanvasElement | undefined): void {
  if (!c) return;
  c.width = 0;
  c.height = 0;
}

const isLost = (g: CanvasRenderingContext2D): boolean => g.isContextLost?.() === true;

function drop(k: string): void {
  const e = cache.get(k);
  if (!e) return;
  cache.delete(k);
  bytes -= e.bytes;
  drops++;
  e.canvas.removeEventListener?.('contextlost', e.lost);
  release(e.canvas);
}

function dropPending(k: string): void {
  release(pending.get(k)?.canvas);
  pending.delete(k);
}

/**
 * Keeps both bounds. The count cap is strict, oldest first (no screen draws anything near SOFT_CACHE_MAX pictures).
 * The byte budget is kept oldest first too, but spares the pictures the current frame has used: a frame
 * whose own pictures exceed the budget exceeds it, rather than repaint them every frame.
 */
function evict(): void {
  while (cache.size > SOFT_CACHE_MAX) drop(cache.keys().next().value as string);
  if (bytes <= SOFT_CACHE_BYTES) return;
  for (const [k, e] of cache) {
    if (bytes <= SOFT_CACHE_BYTES) break;
    if (e.frame !== frame) drop(k);
  }
}

/** A new backing canvas and its context, scaled by density with smoothing on; undefined (remembered) when none can be made. */
function begin(k: string, w: number, h: number, density: number): Pending | undefined {
  const until = failed.get(k);
  if (until !== undefined) {
    if (clock() < until) return undefined;
    failed.delete(k);
  }
  // Whole device pixels, so a blit at (backing size / density) never rescales.
  const canvas = make(Math.ceil(w * density), Math.ceil(h * density));
  const g = canvas?.getContext('2d');
  if (!canvas || !g) {
    release(canvas);
    failed.set(k, clock() + RETRY_MS);
    return undefined;
  }
  g.scale(density, density);
  g.imageSmoothingEnabled = true;
  return { canvas, g, next: 0, frame: 0, asked: 0 };
}

function keep(k: string, canvas: HTMLCanvasElement, g: CanvasRenderingContext2D): HTMLCanvasElement {
  const e: Entry = {
    canvas, g, bytes: canvas.width * canvas.height * 4, frame: thisFrame(),
    lost: () => {
      if (cache.get(k) === e) drop(k);
    },
  };
  canvas.addEventListener?.('contextlost', e.lost);
  cache.set(k, e);
  bytes += e.bytes;
  evict();
  return canvas;
}

/** The kept picture for a full key, refreshed as the newest; none (and forgotten) when its context was lost. */
function hit(k: string): Entry | undefined {
  const e = cache.get(k);
  if (!e) return undefined;
  if (isLost(e.g)) {
    drop(k);
    return undefined;
  }
  cache.delete(k);
  cache.set(k, e);
  e.frame = thisFrame();
  return e;
}

/** The 1 × 1 canvas finishPaint draws onto: made on first use (null when none can be), again after a new factory. */
let finisher: CanvasRenderingContext2D | null | undefined;

/**
 * Has the browser finish painting `canvas` now, by drawing it once onto a 1 × 1 canvas. A browser may record a
 * canvas's drawing and do the work only when the canvas is first drawn from, which would put a picture painted in
 * slices (pictureInSlices) back into one long task at its first blit.
 */
export function finishPaint(canvas: HTMLCanvasElement): void {
  if (finisher === undefined) {
    const c = make(1, 1);
    finisher = c?.getContext('2d') ?? null;
  }
  try {
    finisher?.drawImage(canvas, 0, 0, 1, 1);
  } catch {
    // a canvas that cannot be drawn from has nothing to finish
  }
}

/** Tests only: swap how backing canvases are made (jsdom has no 2D context). Undefined restores the real one. */
export function setCanvasFactory(factory: Factory | undefined): void {
  finisher = undefined;
  make = factory ?? realCanvas;
  clearPictures();
}

/**
 * A picture painted once and kept: `w` × `h` world pixels, backed at `density` pixels each, so blitting it at that
 * density never scales it. `paint` gets a context already scaled by density, with smoothing on. Undefined when no 2D
 * context is available (then not tried again for RETRY_MS). A picture whose context is lost is painted again.
 */
export function picture(key: string, w: number, h: number, paint: Paint, density: number = softDensity()): HTMLCanvasElement | undefined {
  const k = `${key}@${density}`;
  const kept = hit(k);
  if (kept) return kept.canvas;
  const b = begin(k, w, h, density);
  if (!b) return undefined;
  paint(b.g);
  dropPending(k); // a half-painted copy is not needed now
  return keep(k, b.canvas, b.g);
}

/**
 * Paints the next slice of a picture that `slices`, run in order on one context, paint whole (as `picture` would with
 * a paint that runs them all), and keeps it once the last is done. True when the picture is kept (or cannot be made:
 * there is nothing to wait for); false while slices remain, or while it waits for a turn (PENDING_MAX others are half
 * painted and still asked for). A frame can spread a long paint over several calls.
 */
export function pictureInSlices(key: string, w: number, h: number, slices: readonly Paint[], density: number = softDensity()): boolean {
  const k = `${key}@${density}`;
  if (cache.has(k) && hit(k)) {
    dropPending(k);
    return true;
  }
  let p = pending.get(k);
  if (p && isLost(p.g)) {
    dropPending(k);
    p = undefined;
  }
  if (!p) {
    if (pending.size >= PENDING_MAX) {
      // Full: give back the oldest no one is painting any more. While each is still asked for, this one waits (not
      // ready yet) rather than undo another's slices: three painters each giving back the next would never finish.
      const now = thisFrame();
      const left = [...pending].find(([, q]) => q.frame !== now && clock() - q.asked >= PENDING_IN_USE_MS);
      if (!left) return false;
      dropPending(left[0]);
    }
    p = begin(k, w, h, density);
    if (!p) return true;
    pending.set(k, p);
  }
  p.frame = thisFrame();
  p.asked = clock();
  slices[p.next++]!(p.g);
  if (p.next < slices.length) return false;
  pending.delete(k);
  keep(k, p.canvas, p.g);
  return true;
}

/** Whether the picture could not be made (no 2D context) and is not tried again yet: there is nothing to wait for. */
export function pictureFailed(key: string, density: number = softDensity()): boolean {
  const until = failed.get(`${key}@${density}`);
  return until !== undefined && clock() < until;
}

/** Whether the picture is kept at that density (painted, whole, its context not lost). */
export function hasPicture(key: string, density: number = softDensity()): boolean {
  const e = cache.get(`${key}@${density}`);
  return e !== undefined && !isLost(e.g);
}

/**
 * Blits the picture at (x, y), snapped to a device pixel of `density` (the canvas's backing px per canvas px: the
 * screen's soft density by default). Without a picture (no 2D context to make one), paints straight onto `ctx` at that
 * spot instead.
 */
export function drawPicture(
  ctx: CanvasRenderingContext2D,
  key: string,
  w: number,
  h: number,
  x: number,
  y: number,
  paint: Paint,
  density: number = canvasDensity(ctx, softDensity()),
): void {
  const d = density;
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

/** Forgets the pictures whose key starts with `prefix`, or all of them: kept, half-painted, or failed to make. */
export function clearPictures(prefix?: string): void {
  const match = (k: string): boolean => prefix === undefined || k.startsWith(prefix);
  for (const k of [...cache.keys()]) if (match(k)) drop(k);
  for (const k of [...pending.keys()]) if (match(k)) dropPending(k);
  for (const k of [...failed.keys()]) if (match(k)) failed.delete(k);
}

export function pictureCount(): number {
  return cache.size;
}

// For the speed scripts (scripts/perf-pets.mjs), which measure a build from outside: how many pictures are kept, and
// their bytes. Read only; never used by the game.
if (typeof window !== 'undefined') {
  Object.defineProperty(window, '__softPictures', { configurable: true, value: (): { count: number; bytes: number } => ({ count: pictureCount(), bytes }) });
}

/** How many kept pictures have been dropped so far: while it is unchanged, pictures found kept are still kept (unless lost). */
export function pictureDrops(): number {
  return drops;
}

/** The bytes the kept pictures hold (each its backing width × height × 4). */
export function pictureBytes(): number {
  return bytes;
}
