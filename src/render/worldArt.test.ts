import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { recordingCtx } from '../test/recordingCtx';
import { clearPictures, setCanvasFactory } from './soft/softCache';
import { THING_BOX } from './soft/softThings';
import { drawThing, drawTile, preloadWorldArt, type ThingArt, type TileArt } from './worldArt';

// The world's things are drawn by softThings.ts and nothing is loaded. drawThing and drawTile are kept for the older
// marketing pages: these tests pin that they still place things by their old 64 px cell.
const TILES: readonly TileArt[] = ['grass', 'tuft', 'flowers', 'path', 'bank', 'bank-edge', 'fence-h', 'fence-v', 'water', 'water-edge', 'gate'];
/** Every old thing that maps to a soft thing of its own name (the house's two halves are tested apart). */
const OLD_THINGS: readonly Exclude<ThingArt, 'house-l' | 'house-r'>[] = [
  'tree', 'bush', 'nest', 'board', 'bed-empty', 'bed-dry', 'bed-growing', 'bed-ripe', 'bush-bare', 'pot', 'toybox', 'bobber', 'ball',
  'fruit-tree', 'fruit-tree-bare', 'stall', 'decor-spot', 'alert',
];

/** A canvas stand-in whose 2D context records (and draws nothing), so pictures can be made in jsdom. */
function recordingCanvas(w: number, h: number): HTMLCanvasElement {
  const { ctx } = recordingCtx();
  return { width: w, height: h, getContext: () => ctx } as unknown as HTMLCanvasElement;
}

describe('world art (soft)', () => {
  beforeEach(() => {
    clearPictures();
    setCanvasFactory(recordingCanvas);
  });
  afterEach(() => {
    setCanvasFactory(undefined);
    clearPictures();
  });

  it("drawThing blits the soft thing with its feet-centre on its 64 px cell's bottom centre", () => {
    const { ctx, ops } = recordingCtx();
    drawThing(ctx, 'tree', 100, 200);
    const b = THING_BOX.tree;
    expect(ops).toEqual([['drawImage', expect.anything(), 132 - b.w / 2, 264 - (b.h - b.foot), b.w, b.h]]);
  });

  it("house-l draws the whole house centred on its cell's right edge, and house-r draws nothing", () => {
    const { ctx, ops } = recordingCtx();
    drawThing(ctx, 'house-r', 164, 200);
    expect(ops).toEqual([]);
    drawThing(ctx, 'house-l', 100, 200);
    const b = THING_BOX.house;
    expect(ops).toEqual([['drawImage', expect.anything(), 164 - b.w / 2, 264 - (b.h - b.foot), b.w, b.h]]);
  });

  it('every other old thing draws its soft thing of the same name', () => {
    for (const art of OLD_THINGS) {
      const { ctx, ops } = recordingCtx();
      drawThing(ctx, art, 0, 0);
      const b = THING_BOX[art];
      expect(ops, art).toEqual([['drawImage', expect.anything(), 32 - b.w / 2, 64 - (b.h - b.foot), b.w, b.h]]);
    }
  });

  it('preloadWorldArt resolves at once, loading nothing; drawTile draws nothing', async () => {
    let done = false;
    void preloadWorldArt().then(() => { done = true; });
    await Promise.resolve();
    expect(done).toBe(true);
    const { ctx, ops } = recordingCtx();
    for (const art of TILES) drawTile(ctx, art, 0, 0, 'winter');
    expect(ops).toEqual([]);
  });
});
