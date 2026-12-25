import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SeasonKey } from '../../data/seasons';
import { recordingCtx } from '../../test/recordingCtx';
import { clearPictures, pictureCount, setCanvasFactory } from './softCache';
import { SMOKE_FROM, SOFT_THINGS, THING_BOX, drawSoftThing, type SoftThing } from './softThings';

const SEASONS: readonly (SeasonKey | undefined)[] = [undefined, 'spring', 'summer', 'autumn', 'winter'];

/** No canvas at all, so drawSoftThing paints straight onto the context it is given. */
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

/** Paints one thing straight onto a recording context with its feet-centre at (200, 300). */
function painted(art: SoftThing, season?: SeasonKey) {
  const rec = recordingCtx();
  drawSoftThing(rec.ctx, art, 200, 300, season);
  return rec;
}

beforeEach(() => clearPictures());
afterEach(() => {
  setCanvasFactory(undefined);
  clearPictures();
});

describe('SOFT_THINGS and THING_BOX', () => {
  it('list every soft thing once, each with a box', () => {
    expect(SOFT_THINGS).toEqual([
      'house', 'tree', 'bush', 'bush-bare', 'nest', 'board', 'bed-empty', 'bed-dry', 'bed-growing', 'bed-ripe', 'pot', 'toybox',
      'bobber', 'ball', 'fruit-tree', 'fruit-tree-bare', 'stall', 'decor-spot', 'alert', 'note',
    ]);
    expect(Object.keys(THING_BOX).sort()).toEqual([...SOFT_THINGS].sort());
    for (const art of SOFT_THINGS) {
      const b = THING_BOX[art];
      expect(b.w > 0 && b.h > 0, art).toBe(true);
      expect(b.foot >= 0 && b.foot < b.h, art).toBe(true);
    }
  });

  it('keep each thing within its size limit, so nothing covers what it should not', () => {
    for (const art of ['bed-empty', 'bed-dry', 'bed-growing', 'bed-ripe', 'pot', 'toybox'] as const) expect(THING_BOX[art].w, art).toBeLessThanOrEqual(48);
    for (const art of ['tree', 'fruit-tree', 'fruit-tree-bare'] as const) {
      expect(THING_BOX[art].w, art).toBeLessThanOrEqual(72);
      expect(THING_BOX[art].h, art).toBeLessThanOrEqual(96);
    }
    expect(THING_BOX.house.w).toBeLessThanOrEqual(150);
    for (const [art, most] of [['bobber', 12], ['ball', 12], ['decor-spot', 24], ['alert', 16], ['note', 32]] as const) {
      expect(Math.max(THING_BOX[art].w, THING_BOX[art].h), art).toBeLessThanOrEqual(most);
    }
  });
});

describe('drawSoftThing', () => {
  for (const art of SOFT_THINGS) {
    it(`${art}: paints in every season, inside its box`, () => {
      setCanvasFactory(noCanvas);
      const box = THING_BOX[art];
      for (const season of SEASONS) {
        const { ops, bounds } = painted(art, season);
        expect(ops.filter((o) => o[0] === 'fill').length, `${art} ${season}`).toBeGreaterThan(0);
        const b = bounds()!;
        const where = `${art} ${season}: ${JSON.stringify(b)}`;
        expect(b.x0, where).toBeGreaterThanOrEqual(200 - box.w / 2);
        expect(b.x1, where).toBeLessThanOrEqual(200 + box.w / 2);
        expect(b.y0, where).toBeGreaterThanOrEqual(300 - (box.h - box.foot));
        expect(b.y1, where).toBeLessThanOrEqual(300 + box.foot);
      }
    });
  }

  it('draws each state pair as different shapes, not only different colours, in every season', () => {
    setCanvasFactory(noCanvas);
    for (const season of SEASONS) {
      const shapes = (art: SoftThing): string => geometry(painted(art, season).ops);
      expect(shapes('bush'), `${season}`).not.toBe(shapes('bush-bare'));
      expect(shapes('fruit-tree'), `${season}`).not.toBe(shapes('fruit-tree-bare'));
      const beds = (['bed-empty', 'bed-dry', 'bed-growing', 'bed-ripe'] as const).map(shapes);
      expect(new Set(beds).size, `${season}`).toBe(4);
    }
  });

  it('gives crowns blossom in spring and snow in winter, warm leaves in autumn, and snow on the roofs', () => {
    setCanvasFactory(noCanvas);
    const shapes = (art: SoftThing, season?: SeasonKey): string => geometry(painted(art, season).ops);
    const all = (art: SoftThing, season?: SeasonKey): string => JSON.stringify(painted(art, season).ops);
    for (const art of ['tree', 'bush', 'fruit-tree'] as const) {
      expect(shapes(art, 'spring'), art).not.toBe(shapes(art, 'summer'));
      expect(shapes(art, 'winter'), art).not.toBe(shapes(art, 'summer'));
      expect(all(art, 'autumn'), art).not.toBe(all(art, 'summer'));
    }
    for (const art of ['house', 'board', 'stall'] as const) expect(shapes(art, 'winter'), art).not.toBe(shapes(art, 'summer'));
    // seasons off is summer
    for (const art of SOFT_THINGS) expect(all(art, undefined), art).toBe(all(art, 'summer'));
  });

  it('blits one cached picture, unscaled, with its feet-centre at (cx, feetY)', () => {
    setCanvasFactory(recordingCanvas);
    const { ctx, ops } = recordingCtx();
    drawSoftThing(ctx, 'tree', 132, 264);
    drawSoftThing(ctx, 'tree', 10, 20, 'summer');
    const b = THING_BOX.tree;
    expect(ops).toEqual([
      ['drawImage', expect.anything(), 132 - b.w / 2, 264 - (b.h - b.foot), b.w, b.h],
      ['drawImage', expect.anything(), 10 - b.w / 2, 20 - (b.h - b.foot), b.w, b.h],
    ]);
    // the same picture both times: seasons off is summer's
    expect(ops[1]![1]).toBe(ops[0]![1]);
    expect(pictureCount()).toBe(1);
  });

  it('keeps one picture for a thing that looks the same all year, and one per season for a tree', () => {
    setCanvasFactory(recordingCanvas);
    const { ctx } = recordingCtx();
    for (const season of SEASONS) drawSoftThing(ctx, 'ball', 0, 0, season);
    expect(pictureCount()).toBe(1);
    for (const season of SEASONS) drawSoftThing(ctx, 'tree', 0, 0, season);
    expect(pictureCount()).toBe(5);
  });
});

describe('SMOKE_FROM', () => {
  it("every smoke point lies inside its thing's box (from the feet-centre: across -w/2..w/2, up h - foot, down foot)", () => {
    const entries = Object.entries(SMOKE_FROM) as [SoftThing, { x: number; y: number }][];
    expect(entries.length).toBeGreaterThan(0);
    for (const [art, p] of entries) {
      const b = THING_BOX[art];
      expect(Math.abs(p.x), `${art} x`).toBeLessThanOrEqual(b.w / 2);
      expect(p.y, `${art} y`).toBeGreaterThanOrEqual(-(b.h - b.foot));
      expect(p.y, `${art} y`).toBeLessThanOrEqual(b.foot);
    }
  });
});
