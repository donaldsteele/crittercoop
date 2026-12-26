import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fillCtx } from '../../test/fillCtx';
import { recordingCtx } from '../../test/recordingCtx';
import { EXPEDITION_ICONS, drawExpeditionIcon } from '../expeditionArt';
import { drawOverlay } from '../overlays';
import { SPAR_ICONS, drawSparIcon } from '../sparArt';
import { clearPictures, pictureCount, setCanvasFactory } from './softCache';
import {
  OVERLAY_ICONS, SOFT_ICONS, SPAR_SOFT_ICONS, TRIP_ICONS, drawSoftIcon, drawSquarePicture, paintSoftIcon, type SoftIcon,
} from './softIcons';

type Box = { x0: number; y0: number; x1: number; y1: number };
type Poly = readonly (readonly [number, number])[];
const boxOf = (polys: readonly Poly[]): Box | null => {
  const pts = polys.flat();
  if (!pts.length) return null;
  const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
};

/** Where a paint put paint, clips counted (each fill's box cut to its clips' boxes), in the context's outermost units. */
function paintedBox(paint: (g: CanvasRenderingContext2D) => void): Box | null {
  const f = fillCtx();
  paint(f.ctx);
  let all: Box | null = null;
  for (const fill of f.fills) {
    let b = boxOf(fill.polys);
    for (const clip of fill.clips) {
      const c = boxOf(clip);
      if (!b || !c) continue;
      b = { x0: Math.max(b.x0, c.x0), y0: Math.max(b.y0, c.y0), x1: Math.min(b.x1, c.x1), y1: Math.min(b.y1, c.y1) };
      if (b.x0 > b.x1 || b.y0 > b.y1) b = null;
    }
    if (b) all = all ? { x0: Math.min(all.x0, b.x0), y0: Math.min(all.y0, b.y0), x1: Math.max(all.x1, b.x1), y1: Math.max(all.y1, b.y1) } : b;
  }
  return all;
}

/** Where an icon paints, as a grid of cells (every 2 units of its 100-unit box): its silhouette, colour left out. */
function mask(key: SoftIcon): boolean[] {
  const f = fillCtx();
  paintSoftIcon(f.ctx, key, 100);
  const out: boolean[] = [];
  for (let y = 1; y < 100; y += 2) for (let x = 1; x < 100; x += 2) out.push(f.paintedAt(x, y));
  return out;
}
/** How much two masks differ: the cells painted in one and not the other, over the cells painted in either. */
function apart(a: readonly boolean[], b: readonly boolean[]): number {
  let either = 0, one = 0;
  a.forEach((v, i) => {
    if (v || b[i]) either++;
    if (v !== b[i]) one++;
  });
  return either ? one / either : 0;
}

/** Every colour a paint used, lower case: flat fill styles and gradient stops. */
function coloursUsed(ops: unknown[][]): Set<string> {
  const out = new Set<string>();
  for (const o of ops) {
    if (o[0] === 'set' && (o[1] === 'fillStyle' || o[1] === 'strokeStyle') && typeof o[2] === 'string') out.add(o[2].toLowerCase());
    if (o[0] === 'addColorStop') out.add(String(o[2]).toLowerCase());
  }
  return out;
}
/** A paint's geometry alone: its ops with every colour taken out. */
const geometry = (ops: unknown[][]): string => JSON.stringify(ops.filter((o) => o[0] !== 'addColorStop' && !(o[0] === 'set' && (o[1] === 'fillStyle' || o[1] === 'strokeStyle'))));

function recordingCanvas(w: number, h: number): HTMLCanvasElement {
  const { ctx } = recordingCtx();
  return { width: w, height: h, getContext: () => ctx } as unknown as HTMLCanvasElement;
}
/** A recording context set up as a canvas is: drawing units scaled by the canvas density. */
function canvasCtx(density: number) {
  const rec = recordingCtx();
  rec.ctx.setTransform(density, 0, 0, density, 0, 0);
  rec.ops.length = 0;
  return rec;
}
type Blit = [string, HTMLCanvasElement, number, number, number, number];
const blits = (ops: unknown[][]): Blit[] => ops.filter((o) => o[0] === 'drawImage') as Blit[];

const SETS: Record<string, readonly SoftIcon[]> = { overlays: OVERLAY_ICONS, spar: SPAR_SOFT_ICONS, trips: TRIP_ICONS };

beforeEach(() => clearPictures());
afterEach(() => {
  setCanvasFactory(undefined);
  clearPictures();
});

describe('the soft icons', () => {
  it('are the four overlays, the eight spar icons and the seven trip icons, under keys that never collide', () => {
    expect([...OVERLAY_ICONS].sort()).toEqual(['heart', 'note', 'sparkle', 'zzz']);
    expect([...SPAR_SOFT_ICONS].sort()).toEqual([...SPAR_ICONS].sort());
    expect([...TRIP_ICONS].sort()).toEqual(EXPEDITION_ICONS.map((k) => `trip:${k}`).sort());
    expect(SOFT_ICONS).toHaveLength(19);
    expect(new Set(SOFT_ICONS).size).toBe(19);
    expect([...SOFT_ICONS].sort()).toEqual([...OVERLAY_ICONS, ...SPAR_SOFT_ICONS, ...TRIP_ICONS].sort());
    // the overlay's note and the trip's note are two icons
    expect(SOFT_ICONS).toContain('note');
    expect(SOFT_ICONS).toContain('trip:note');
  });

  it('every icon paints something, in soft shapes and colours: no strokes, never black', () => {
    for (const key of SOFT_ICONS) {
      const rec = recordingCtx();
      paintSoftIcon(rec.ctx, key, 100);
      expect(rec.ops.filter((o) => o[0] === 'fill').length, key).toBeGreaterThan(3);
      expect(rec.ops.some((o) => o[0] === 'stroke' || o[0] === 'strokeRect'), key).toBe(false);
      for (const c of coloursUsed(rec.ops)) expect(c, key).not.toMatch(/^#0{6}$|^rgba\(0,0,0,/);
    }
  });

  it('every icon stays inside its box, at any size, and nearly fills it', () => {
    for (const key of SOFT_ICONS) {
      for (const size of [100, 24, 16]) {
        const b = paintedBox((g) => paintSoftIcon(g, key, size))!;
        expect(b, key).not.toBeNull();
        expect(b.x0, `${key} ${size}`).toBeGreaterThanOrEqual(0);
        expect(b.y0, `${key} ${size}`).toBeGreaterThanOrEqual(0);
        expect(b.x1, `${key} ${size}`).toBeLessThanOrEqual(size);
        expect(b.y1, `${key} ${size}`).toBeLessThanOrEqual(size);
        // read at 8 to 16 layout px: the art is big in its box, as the old cells were
        expect(Math.max(b.x1 - b.x0, b.y1 - b.y0) / size, `${key} ${size}`).toBeGreaterThan(0.8);
      }
    }
  });

  it('any two icons of a set differ in shape', () => {
    for (const [name, keys] of Object.entries(SETS)) {
      const shapes = keys.map((key) => {
        const rec = recordingCtx();
        paintSoftIcon(rec.ctx, key, 100);
        return geometry(rec.ops);
      });
      expect(new Set(shapes).size, name).toBe(keys.length);
    }
  });

  it('heart, zzz, sparkle and note differ by outline, not only colour', () => {
    const masks = OVERLAY_ICONS.map((k) => [k, mask(k)] as const);
    for (const [a, ma] of masks) for (const [b, mb] of masks) {
      if (a >= b) continue;
      expect(apart(ma, mb), `${a} and ${b}`).toBeGreaterThan(0.4);
    }
  });

  it('Pounce, Guard and Trick differ by outline, and so do hit and crit', () => {
    // a paw of five pads, a shield and a disc (the old cells' shapes); a burst with rays and a five-pointed star
    // each pair kept near its own margin (measured 0.40, 0.28 and 0.32): the paw against either is well apart, and so
    // are the burst and the star, glows and all; the shield and the disc are closest, so their shapes are checked below
    const pairs: [SoftIcon, SoftIcon, number][] = [['pounce', 'guard', 0.25], ['pounce', 'trick', 0.25], ['hit', 'crit', 0.25], ['guard', 'trick', 0.15]];
    for (const [a, b, least] of pairs) expect(apart(mask(a), mask(b)), `${a} and ${b}`).toBeGreaterThan(least);
    // the shield has square shoulders and a point below; the disc is round, its edge clear of the corners and as low
    const shield = fillCtx(), disc = fillCtx();
    paintSoftIcon(shield.ctx, 'guard', 100);
    paintSoftIcon(disc.ctx, 'trick', 100);
    for (const [x, y] of [[14, 11], [86, 11]]) {
      expect(shield.paintedAt(x!, y!), `guard at ${x}, ${y}`).toBe(true);
      expect(disc.paintedAt(x!, y!), `trick at ${x}, ${y}`).toBe(false);
    }
    expect(shield.span(80, 50)![1] - shield.span(80, 50)![0]).toBeLessThan(disc.span(80, 50)![1] - disc.span(80, 50)![0]);
  });

  it('an unknown key paints and draws nothing, and does not throw', () => {
    setCanvasFactory(recordingCanvas);
    for (const key of ['nope', 'trip:nope', 'overlay:heart', 'mossy-woods', 'toString', '__proto__', 'constructor', '']) {
      const paint = recordingCtx();
      expect(() => paintSoftIcon(paint.ctx, key as SoftIcon, 100), key).not.toThrow();
      expect(paint.ops, key).toEqual([]);
      const rec = canvasCtx(2);
      expect(() => drawSoftIcon(rec.ctx, key as SoftIcon, 0, 0, 16, 2), key).not.toThrow();
      expect(rec.ops, key).toEqual([]);
    }
    expect(pictureCount()).toBe(0);
  });
});

describe('drawSoftIcon', () => {
  it('paints one picture per icon and landed size, blitted unscaled with its top-left on (x, y)', () => {
    const made: [number, number][] = [];
    setCanvasFactory((w, h) => (made.push([w, h]), recordingCanvas(w, h)));
    const rec = canvasCtx(2);
    drawSoftIcon(rec.ctx, 'heart', 6, 4, 16, 2);
    drawSoftIcon(rec.ctx, 'heart', 30, 4, 16, 2);
    expect(pictureCount()).toBe(1);
    expect(made).toEqual([[32, 32]]);
    const [a, b] = blits(rec.ops);
    expect(a![1]).toBe(b![1]);
    expect([a![2], a![3], a![4], a![5]]).toEqual([6, 4, 16, 16]);
    expect([b![2], b![3], b![4], b![5]]).toEqual([30, 4, 16, 16]);
    // another size is another picture, and so is the other note
    drawSoftIcon(rec.ctx, 'heart', 0, 0, 24, 2);
    drawSoftIcon(rec.ctx, 'note', 0, 0, 16, 2);
    drawSoftIcon(rec.ctx, 'trip:note', 0, 0, 16, 2);
    expect(pictureCount()).toBe(4);
    const [, , , n1, n2] = blits(rec.ops);
    expect(n1![1]).not.toBe(n2![1]);
  });

  it('under a scale(2) (the coop\'s zoom, a postcard) blits at its backing size ÷ density ÷ 2, on a device pixel', () => {
    setCanvasFactory(recordingCanvas);
    for (const density of [1, 1.5, 2, 3]) {
      for (const key of ['zzz', 'crit', 'trip:signpost'] as const) {
        clearPictures();
        const rec = canvasCtx(density);
        rec.ctx.translate(0.3, 0.7);
        rec.ctx.scale(2, 2);
        drawSoftIcon(rec.ctx, key, 10.2, 5.1, 8, density);
        const [blit] = blits(rec.ops);
        expect(blits(rec.ops), `${key} @${density}`).toHaveLength(1);
        const pic = blit![1];
        expect(pic.width, `${key} @${density}`).toBe(Math.round(8 * density * 2));
        expect(blit![4], `${key} @${density}`).toBeCloseTo(pic.width / density / 2, 9);
        expect(blit![5], `${key} @${density}`).toBeCloseTo(pic.height / density / 2, 9);
        // its top-left lands on a device pixel, within one of where it was asked for
        const dx = density * (0.3 + 2 * blit![2]), dy = density * (0.7 + 2 * blit![3]);
        expect(Math.abs(dx - Math.round(dx)), `${key} @${density}`).toBeLessThan(1e-6);
        expect(Math.abs(dy - Math.round(dy)), `${key} @${density}`).toBeLessThan(1e-6);
        expect(Math.abs(blit![2] - 10.2) * 2 * density, `${key} @${density}`).toBeLessThanOrEqual(0.5 + 1e-9);
        expect(Math.abs(blit![3] - 5.1) * 2 * density, `${key} @${density}`).toBeLessThanOrEqual(0.5 + 1e-9);
      }
    }
  });

  it('under a mirror (a flipped context) lands in its own square, unscaled', () => {
    setCanvasFactory(recordingCanvas);
    const rec = recordingCtx();
    rec.ctx.setTransform(-2, 0, 0, 2, 200, 0);
    drawSoftIcon(rec.ctx, 'pounce', 20, 10, 8, 2);
    const [blit] = blits(rec.ops);
    expect(blit![1].width).toBe(16);
    expect([blit![2], blit![3], blit![4], blit![5]]).toEqual([20, 10, 8, 8]);
  });

  it('without a picture (no 2D context) paints straight on, in the same square', () => {
    setCanvasFactory(() => undefined);
    for (const key of SOFT_ICONS) {
      const direct = paintedBox((g) => drawSoftIcon(g, key, 12, 30, 16, 1))!;
      const own = paintedBox((g) => { g.translate(12, 30); paintSoftIcon(g, key, 16); })!;
      for (const k of ['x0', 'y0', 'x1', 'y1'] as const) expect(direct[k], `${key} ${k}`).toBeCloseTo(own[k], 9);
    }
  });
});

describe('drawSquarePicture', () => {
  it('paints its 100-unit square once per key and landed size, as drawSoftIcon does', () => {
    const made: [number, number][] = [];
    setCanvasFactory((w, h) => (made.push([w, h]), recordingCanvas(w, h)));
    let paints = 0;
    const paint = (g: CanvasRenderingContext2D): void => {
      paints++;
      g.fillRect(0, 0, 100, 100);
    };
    const rec = canvasCtx(3);
    drawSquarePicture(rec.ctx, 'test:square', 1, 2, 10, paint, 3);
    drawSquarePicture(rec.ctx, 'test:square', 40, 2, 10, paint, 3);
    expect(paints).toBe(1);
    expect(made).toEqual([[30, 30]]);
    expect(blits(rec.ops).map((b) => [b[2], b[3], b[4], b[5]])).toEqual([[1, 2, 10, 10], [40, 2, 10, 10]]);
    drawSquarePicture(rec.ctx, 'test:square', 0, 0, 20, paint, 3);
    expect(paints).toBe(2);
  });
});

describe('the old draw functions forward to the soft icons, in their old boxes', () => {
  it('drawOverlay is 8 × scale, drawSparIcon 8 × scale, drawExpeditionIcon 16 × scale', () => {
    setCanvasFactory(recordingCanvas);
    const rec = canvasCtx(2);
    drawOverlay(rec.ctx, 'zzz', 5, 6, 3);
    drawSparIcon(rec.ctx, 'ribbon', 7, 8, 2);
    drawExpeditionIcon(rec.ctx, 'note', 9, 10, 3);
    const [o, s, e] = blits(rec.ops);
    expect([o![2], o![3], o![4], o![5], o![1].width]).toEqual([5, 6, 24, 24, 48]);
    expect([s![2], s![3], s![4], s![5], s![1].width]).toEqual([7, 8, 16, 16, 32]);
    expect([e![2], e![3], e![4], e![5], e![1].width]).toEqual([9, 10, 48, 48, 96]);
    // the overlay's note and the trip's note are not the same picture
    drawOverlay(rec.ctx, 'note', 0, 0, 6);
    drawExpeditionIcon(rec.ctx, 'note', 0, 0, 3);
    const [, , , on, en] = blits(rec.ops);
    expect(on![1]).not.toBe(en![1]);
    // nothing switches smoothing off any more: the pictures blit unscaled
    expect(rec.ops.some((op) => op[0] === 'set' && op[1] === 'imageSmoothingEnabled')).toBe(false);
  });

  it('each draws every icon of its set as that soft icon', () => {
    setCanvasFactory(recordingCanvas);
    const same = (draw: (g: CanvasRenderingContext2D) => void, key: SoftIcon, size: number): void => {
      const a = canvasCtx(2), b = canvasCtx(2);
      draw(a.ctx);
      drawSoftIcon(b.ctx, key, 3, 4, size, 2);
      expect(blits(a.ops)[0]![1], key).toBe(blits(b.ops)[0]![1]);
    };
    for (const k of OVERLAY_ICONS) same((g) => drawOverlay(g, k as 'heart', 3, 4, 2), k, 16);
    for (const k of SPAR_ICONS) same((g) => drawSparIcon(g, k, 3, 4, 2), k, 16);
    for (const k of EXPEDITION_ICONS) same((g) => drawExpeditionIcon(g, k, 3, 4, 2), `trip:${k}`, 32);
  });
});
