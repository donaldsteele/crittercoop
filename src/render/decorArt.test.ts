import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DECOR, YARD_SLOTS } from '../data';
import type { DecorPlacement } from '../data';

type Mod = typeof import('./decorArt');

/** A context that records drawImage calls (source x, destination x, y, size) and fills. */
function fakeCtx() {
  const images: number[][] = [];
  const fills: string[] = [];
  const raw = {
    fillStyle: '', imageSmoothingEnabled: true,
    drawImage: (_i: unknown, sx: number, sy: number, sw: number, sh: number, dx: number, dy: number, dw: number, dh: number) => { images.push([sx, sy, sw, sh, dx, dy, dw, dh]); },
    fillRect: (...r: number[]) => { fills.push(`${raw.fillStyle} ${r.join(',')}`); },
  };
  return { ctx: raw as unknown as CanvasRenderingContext2D, images, fills };
}

/** A fresh copy of the module, with a sheet loaded when `loaded`. */
async function load(loaded: boolean): Promise<Mod> {
  vi.resetModules();
  vi.stubGlobal('Image', class { src = ''; decode = () => Promise.resolve(); });
  const mod = await import('./decorArt');
  if (loaded) await mod.preloadDecorArt();
  return mod;
}

beforeEach(() => { vi.resetModules(); });
afterEach(() => { vi.unstubAllGlobals(); });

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
      const { ctx, images, fills } = fakeCtx();
      drawBackDecor(ctx, placements, 288, 156, 4);
      return { images, fills };
    };
    expect(run(undefined)).toEqual({ images: [], fills: [] });
    expect(run([])).toEqual({ images: [], fills: [] });
    const mixed: DecorPlacement[] = [{ slot: 0, decorId: 6 }, { slot: 3, decorId: 1 }, { slot: 1, decorId: 16 }, { slot: 7, decorId: 2 }];
    const { images } = run(mixed);
    const a = slotBox(0, 288, 156, 4), b = slotBox(1, 288, 156, 4);
    expect(images).toEqual([[5 * 24, 0, 24, 24, a.x, a.y, 72, 72], [15 * 24, 0, 24, 24, b.x, b.y, 72, 72]]);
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
    const { ctx, images } = fakeCtx();
    front[1]!.draw(ctx);
    const box = slotBox(9, 288, 156, 4);
    expect(images).toEqual([[19 * 24, 0, 24, 24, box.x, box.y, 48, 48]]);
  });

  it('drawDecor draws nothing for an unknown id or before the sheet loads', async () => {
    const before = await load(false);
    const a = fakeCtx();
    before.drawDecor(a.ctx, 1, 0, 0, 4);
    expect(a.images).toEqual([]);
    const after = await load(true);
    const b = fakeCtx();
    after.drawDecor(b.ctx, 999, 0, 0, 4);
    after.drawDecor(b.ctx, 0, 0, 0, 4);
    expect(b.images).toEqual([]);
    after.drawDecor(b.ctx, DECOR.length, 10, 20, 4);
    expect(b.images).toEqual([[(DECOR.length - 1) * 24, 0, 24, 24, 10, 20, 48, 48]]);
  });

  it('a sheet that fails to load never rejects', async () => {
    vi.resetModules();
    vi.stubGlobal('Image', class { src = ''; decode = () => Promise.reject(new Error('no')); });
    const mod = await import('./decorArt');
    await expect(mod.preloadDecorArt()).resolves.toBeUndefined();
  });

  it('drawSlotMarks frames every spot in frost corners, and the selected one in gold', async () => {
    const { DECOR_SLOTS, drawSlotMarks } = await load(false);
    const { ctx, fills } = fakeCtx();
    drawSlotMarks(ctx, 288, 156, 4, 7);
    expect(fills.filter((f) => f.startsWith('#e6eef2'))).toHaveLength(8 * (DECOR_SLOTS.length - 1));
    expect(fills.filter((f) => f.startsWith('#f7c84a'))).toHaveLength(8);
    const none = fakeCtx();
    drawSlotMarks(none.ctx, 288, 156, 4, undefined);
    expect(none.fills.filter((f) => f.startsWith('#f7c84a'))).toHaveLength(0);
    expect(none.fills).toHaveLength(8 * DECOR_SLOTS.length);
  });
});
