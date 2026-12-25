import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DECOR, YARD_SLOTS } from '../data';
import type { DecorPlacement } from '../data';
import { recordingCtx } from '../test/recordingCtx';
import { clearPictures, setCanvasFactory } from './soft/softCache';

type Mod = typeof import('./decorArt');

// Replaced (soft art, Task 5): the drawImage halves of "drawBackDecor draws only back slots" and "groundDecor gives every
// ground piece its feet", "drawDecor draws nothing for an unknown id or before the sheet loads" and "a sheet that fails
// to load never rejects" pinned the old sheet's drawImage calls and its loading. The pieces are drawn now, each from one
// cached picture: the tests below check the same things through those pictures' blits.

/** A context that records its picture blits, each as [x, y, w, h, picture backing w, picture backing h]. */
function blitCtx() {
  const rec = recordingCtx();
  const blits = (): number[][] => rec.ops.filter((o) => o[0] === 'drawImage').map((o) => {
    const img = o[1] as { width: number; height: number };
    return [...(o.slice(2) as number[]), img.width, img.height];
  });
  return { ctx: rec.ctx, blits };
}

/** A canvas stand-in whose 2D context records (and draws nothing), so pictures can be made in jsdom. */
function recordingCanvas(w: number, h: number): HTMLCanvasElement {
  const { ctx } = recordingCtx();
  return { width: w, height: h, getContext: () => ctx } as unknown as HTMLCanvasElement;
}

/** The module. Nothing loads any more (the pieces are drawn), so there is no "before the sheet loads". */
async function load(_loaded: boolean): Promise<Mod> {
  return import('./decorArt');
}

beforeEach(() => {
  clearPictures();
  setCanvasFactory((w, h) => recordingCanvas(w, h));
});
afterEach(() => {
  vi.unstubAllGlobals();
  setCanvasFactory(undefined);
  clearPictures();
});

describe('decor spots', () => {
  it('DECOR_SLOTS has one position per YARD_SLOTS index; at w 288, groundY 156, p 4 the hilltop feet are 146, the seam spots 168 to 192 and the front row 196, and every slot box is inside the canvas', async () => {
    const { DECOR_SLOTS, slotFeet, slotBox } = await load(false);
    expect(DECOR_SLOTS).toHaveLength(YARD_SLOTS.length);
    expect([2, 3, 4, 5].map((s) => slotFeet(s, 288, 156, 4))).toEqual([{ x: 72, feet: 168 }, { x: 144, feet: 176 }, { x: 216, feet: 184 }, { x: 264, feet: 192 }]);
    for (const slot of [6, 7, 8, 9]) expect(slotFeet(slot, 288, 156, 4).feet).toBe(196);
    expect(slotFeet(0, 288, 156, 4)).toEqual({ x: 108, feet: 146 });
    expect(slotFeet(1, 288, 156, 4)).toEqual({ x: 252, feet: 146 });
    expect([6, 7, 8, 9].map((s) => slotFeet(s, 288, 156, 4).x)).toEqual([24, 108, 180, 240]);
    YARD_SLOTS.forEach((kind, s) => {
      const b = slotBox(s, 288, 156, 4);
      expect([b.w, b.h]).toEqual(kind === 'back' ? [72, 72] : [48, 48]);
      expect(b.x, `slot ${s}`).toBeGreaterThanOrEqual(0);
      expect(b.x + b.w, `slot ${s}`).toBeLessThanOrEqual(288);
      expect(b.y, `slot ${s}`).toBeGreaterThanOrEqual(0);
      expect(b.y + b.h, `slot ${s}`).toBeLessThanOrEqual(200);
      expect(b.y + b.h).toBe(slotFeet(s, 288, 156, 4).feet);
    });
  });

  it('drawBackDecor draws only back slots, and nothing for undefined or []', async () => {
    const { drawBackDecor, slotBox } = await load(true);
    const run = (placements: readonly DecorPlacement[] | undefined) => {
      const { ctx, blits } = blitCtx();
      drawBackDecor(ctx, placements, 288, 156, 4, 1);
      return blits();
    };
    expect(run(undefined)).toEqual([]);
    expect(run([])).toEqual([]);
    const mixed: DecorPlacement[] = [{ slot: 0, decorId: 6 }, { slot: 3, decorId: 1 }, { slot: 1, decorId: 16 }, { slot: 7, decorId: 2 }];
    const a = slotBox(0, 288, 156, 4), b = slotBox(1, 288, 156, 4);
    expect(run(mixed)).toEqual([[a.x, a.y, 72, 72, 72, 72], [b.x, b.y, 72, 72, 72, 72]]);
  });

  it("drawBackDecor and groundDecor draw at the canvas's density when given one, and the soft density otherwise", async () => {
    const { drawBackDecor, groundDecor, slotBox } = await load(true);
    const placements: DecorPlacement[] = [{ slot: 0, decorId: 6 }, { slot: 6, decorId: 2 }];
    const back = blitCtx();
    drawBackDecor(back.ctx, placements, 288, 156, 4, 2);
    const a = slotBox(0, 288, 156, 4);
    expect(back.blits()).toEqual([[a.x, a.y, 72, 72, 144, 144]]);
    const ground = blitCtx();
    for (const piece of groundDecor(placements, 288, 156, 4, 'front', 2)) piece.draw(ground.ctx);
    const g = slotBox(6, 288, 156, 4);
    expect(ground.blits()).toEqual([[g.x, g.y, 48, 48, 96, 96]]);
    vi.stubGlobal('devicePixelRatio', 2);
    const plain = blitCtx();
    for (const piece of groundDecor(placements, 288, 156, 4)) piece.draw(plain.ctx);
    expect(plain.blits()).toEqual([[g.x, g.y, 48, 48, 96, 96]]);
  });

  it('groundDecor gives every ground piece (slots 2-9) its feet, or one row of them, and never a hilltop piece', async () => {
    const { groundDecor, slotBox } = await load(true);
    const placements: DecorPlacement[] = [{ slot: 0, decorId: 6 }, { slot: 2, decorId: 1 }, { slot: 5, decorId: 3 }, { slot: 6, decorId: 2 }, { slot: 9, decorId: 20 }];
    const back = groundDecor(placements, 288, 156, 4, 'back');
    const front = groundDecor(placements, 288, 156, 4, 'front');
    expect(back.map((b) => b.feet)).toEqual([168, 192]);
    expect(front.map((f) => f.feet)).toEqual([196, 196]);
    expect(groundDecor(placements, 288, 156, 4).map((g) => g.feet)).toEqual([168, 192, 196, 196]);
    expect(groundDecor(undefined, 288, 156, 4, 'front')).toEqual([]);
    expect(groundDecor([], 288, 156, 4, 'back')).toEqual([]);
    const { ctx, blits } = blitCtx();
    groundDecor(placements, 288, 156, 4, 'front', 1)[1]!.draw(ctx);
    const box = slotBox(9, 288, 156, 4);
    expect(blits()).toEqual([[box.x, box.y, 48, 48, 48, 48]]);
  });

  it('drawDecor draws nothing for an unknown id, and a piece in its 12p square at (x, y)', async () => {
    const { drawDecor } = await load(true);
    const b = blitCtx();
    drawDecor(b.ctx, 999, 0, 0, 4, 48, 1);
    drawDecor(b.ctx, 0, 0, 0, 4, 48, 1);
    expect(b.blits()).toEqual([]);
    drawDecor(b.ctx, DECOR.length, 10, 20, 4, 48, 1);
    expect(b.blits()).toEqual([[10, 20, 48, 48, 48, 48]]);
  });

  it('preloadDecorArt resolves at once and loads nothing', async () => {
    const made = vi.fn();
    vi.stubGlobal('Image', class { constructor() { made(); } });
    const mod = await load(true);
    await expect(mod.preloadDecorArt()).resolves.toBeUndefined();
    expect(made).not.toHaveBeenCalled();
  });
});
