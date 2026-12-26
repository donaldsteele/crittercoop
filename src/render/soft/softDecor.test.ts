import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DECOR } from '../../data';
import { recordingCtx } from '../../test/recordingCtx';
import { drawDecor } from '../decorArt';
import { clearPictures, pictureCount, setCanvasFactory } from './softCache';
import { DECOR_ART, drawSoftDecor, paintSoftDecor } from './softDecor';

/** No canvas at all, so a piece paints straight onto the context it is given. */
const noCanvas = (): undefined => undefined;

/** A canvas stand-in whose 2D context records (and draws nothing), so pictures can be made in jsdom. */
function recordingCanvas(w: number, h: number): HTMLCanvasElement {
  const { ctx } = recordingCtx();
  return { width: w, height: h, getContext: () => ctx } as unknown as HTMLCanvasElement;
}

/** The calls with every colour taken out (fill and stroke styles, gradients): only the shapes drawn, and where. */
function geometry(ops: unknown[][]): string {
  const colour = (o: unknown[]): boolean =>
    (o[0] === 'set' && (o[1] === 'fillStyle' || o[1] === 'strokeStyle')) || o[0] === 'addColorStop' || o[0] === 'createLinearGradient' || o[0] === 'createRadialGradient';
  return JSON.stringify(ops.filter((o) => !colour(o)));
}

beforeEach(() => clearPictures());
afterEach(() => {
  setCanvasFactory(undefined);
  clearPictures();
  vi.unstubAllGlobals();
});

describe('the soft decor', () => {
  it('every piece in DECOR paints inside its square, standing on its bottom edge, at p 1 (12 px) and at p 2 with size 36', () => {
    setCanvasFactory(noCanvas);
    expect(DECOR).toHaveLength(20);
    for (const d of DECOR) {
      for (const [x, y, p, size] of [[5, 7, 1, undefined], [10, 20, 2, 36]] as const) {
        const rec = recordingCtx();
        if (size === undefined) drawDecor(rec.ctx, d.id, x, y, p);
        else drawDecor(rec.ctx, d.id, x, y, p, size);
        const side = size ?? 12 * p;
        const where = `${d.key} at ${side} px`;
        expect(rec.ops.filter((o) => o[0] === 'fill').length, where).toBeGreaterThan(0);
        const b = rec.bounds()!;
        expect(b.x0, where).toBeGreaterThanOrEqual(x);
        expect(b.y0, where).toBeGreaterThanOrEqual(y);
        expect(b.x1, where).toBeLessThanOrEqual(x + side);
        expect(b.y1, where).toBeLessThanOrEqual(y + side);
        // its base (and the soft shadow round it) is on the square's bottom edge
        expect(b.y1, where).toBeGreaterThan(y + side - (3 * side) / DECOR_ART);
      }
    }
  });

  it('all 20 pieces record pairwise different path geometry', () => {
    const shapes = DECOR.map((d) => {
      const rec = recordingCtx();
      paintSoftDecor(rec.ctx, d.id);
      return geometry(rec.ops);
    });
    expect(new Set(shapes).size).toBe(DECOR.length);
  });

  it('an id not in DECOR records nothing and does not throw (an older or hand-edited save)', () => {
    for (const id of [999, 0, -1, 1.5, Number.NaN, DECOR.length + 1]) {
      const rec = recordingCtx();
      expect(() => drawDecor(rec.ctx, id, 0, 0, 2)).not.toThrow();
      expect(() => paintSoftDecor(rec.ctx, id)).not.toThrow();
      expect(() => drawSoftDecor(rec.ctx, id, 0, 0, 24, 2)).not.toThrow();
      expect(rec.ops, `id ${id}`).toEqual([]);
    }
    expect(pictureCount()).toBe(0);
  });

  it('is deterministic and never uses black', () => {
    for (const d of DECOR) {
      const a = recordingCtx(), b = recordingCtx();
      paintSoftDecor(a.ctx, d.id);
      paintSoftDecor(b.ctx, d.id);
      expect(JSON.stringify(a.ops), d.key).toBe(JSON.stringify(b.ops));
      const colours = a.ops.filter((o) => o[0] === 'set' && (o[1] === 'fillStyle' || o[1] === 'strokeStyle')).map((o) => String(o[2]).toLowerCase());
      for (const c of colours) expect(['#000', '#000000', 'black', 'rgb(0,0,0)'], d.key).not.toContain(c);
    }
  });

  it('blits one cached picture per piece, size and density, painted at the size it is drawn at, on a device pixel', () => {
    const made: [number, number][] = [];
    setCanvasFactory((w, h) => (made.push([w, h]), recordingCanvas(w, h)));
    const rec = recordingCtx();
    // a ground piece in the world: 24 px at density 2
    drawDecor(rec.ctx, 3, 10.3, 20.6, 2, 24, 2);
    expect(made).toEqual([[48, 48]]);
    const blits = (): unknown[][] => rec.ops.filter((o) => o[0] === 'drawImage');
    expect(blits()).toHaveLength(1);
    expect(blits()[0]!.slice(2)).toEqual([10.5, 20.5, 24, 24]);
    // the same piece, size and density again: the same picture, nothing new painted
    drawDecor(rec.ctx, 3, 40, 40, 2, 24, 2);
    expect(made).toHaveLength(1);
    expect(pictureCount()).toBe(1);
    // an icon: 12 canvas px on a canvas backed at 4 px each (24 CSS px at dpr 2): its own picture, 48 backing px
    drawDecor(rec.ctx, 3, 0, 0, 1, 12, 4);
    expect(made[1]).toEqual([48, 48]);
    expect(blits().at(-1)!.slice(2)).toEqual([0, 0, 12, 12]);
    // a hilltop piece (36 px), another density, another piece: another picture each
    drawDecor(rec.ctx, 6, 0, 0, 2, 36, 2);
    expect(made[2]).toEqual([72, 72]);
    drawDecor(rec.ctx, 3, 0, 0, 2, 24, 1);
    expect(made[3]).toEqual([24, 24]);
    drawDecor(rec.ctx, 4, 0, 0, 2, 24, 2);
    expect(pictureCount()).toBe(5);
    // a picture is never scaled when drawn: each is blitted at its backing size over its density
    expect(rec.ops.some((o) => o[0] === 'scale')).toBe(false);
    const densities = [2, 2, 4, 2, 1, 2];
    expect(blits()).toHaveLength(densities.length);
    blits().forEach((b, i) => {
      const img = b[1] as { width: number; height: number };
      expect([img.width, img.height], `blit ${i}`).toEqual([(b[4] as number) * densities[i]!, (b[5] as number) * densities[i]!]);
    });
  });

  it("drawDecor's density is the world's soft density by default", () => {
    const made: [number, number][] = [];
    setCanvasFactory((w, h) => (made.push([w, h]), recordingCanvas(w, h)));
    vi.stubGlobal('devicePixelRatio', 2);
    drawDecor(recordingCtx().ctx, 1, 0, 0, 2);
    vi.stubGlobal('devicePixelRatio', 3);
    drawDecor(recordingCtx().ctx, 2, 0, 0, 2, 36);
    vi.stubGlobal('devicePixelRatio', 1);
    drawDecor(recordingCtx().ctx, 5, 0, 0, 1);
    expect(made).toEqual([[48, 48], [72, 72], [12, 12]]);
  });
});
