import { afterEach, describe, expect, it, vi } from 'vitest';
import { HATS } from '../data';
import { HAT_ANCHORS } from '../data/hatAnchors';
import { ART_SCALE } from './sprites';

/** An Image stand-in whose decode() settles as `ok` says, recording every src it is given. */
function stubImage(ok: boolean): string[] {
  const srcs: string[] = [];
  vi.stubGlobal('Image', class {
    width = 0;
    height = 0;
    set src(v: string) { srcs.push(v); }
    decode(): Promise<void> { return ok ? Promise.resolve() : Promise.reject(new Error('broken')); }
  });
  return srcs;
}

function fakeCtx() {
  const calls: { op: string; args: unknown[] }[] = [];
  const rec = (op: string) => (...args: unknown[]) => { calls.push({ op, args }); };
  const ctx = { imageSmoothingEnabled: true, drawImage: rec('drawImage'), save: rec('save'), restore: rec('restore'), translate: rec('translate'), scale: rec('scale') };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
}

/** A fresh copy of the module, so each test starts with no sheets loaded. */
const fresh = async () => { vi.resetModules(); return import('./hats'); };

afterEach(() => { vi.unstubAllGlobals(); });

describe('hat anchors and boxes', () => {
  it('anchorFrame maps idle0 and idle1 to idle; hatAnchor falls back to idle for a frame without its own point', async () => {
    const { anchorFrame, hatAnchor } = await fresh();
    expect(anchorFrame('idle0')).toBe('idle');
    expect(anchorFrame('idle1')).toBe('idle');
    for (const f of ['eat', 'sleep', 'happy', 'sad'] as const) expect(anchorFrame(f)).toBe(f);
    for (const [key, a] of Object.entries(HAT_ANCHORS)) {
      for (const stage of ['baby', 'adult'] as const) {
        for (const spot of ['head', 'neck'] as const) {
          const fa = a[stage][spot];
          expect(hatAnchor(key, stage, 'idle1', spot)).toEqual(fa.idle);
          for (const f of ['eat', 'sleep', 'happy', 'sad'] as const) expect(hatAnchor(key, stage, f, spot)).toEqual(fa[f] ?? fa.idle);
        }
      }
    }
    expect(hatAnchor('nope', 'baby', 'idle0', 'head')).toBeUndefined();
  });

  it('hatBox puts the cell bottom centre on the anchor at s = 1, 2 and 3, for baby and adult cells', async () => {
    const { HAT_CELL, hatAnchor, hatBox } = await fresh();
    for (const stage of ['baby', 'adult'] as const) {
      for (const s of [1, 2, 3]) {
        const [ax, ay] = hatAnchor('fox', stage, 'idle0', 'head')!;
        const box = hatBox(1, 'fox', stage, 'idle0', 10, 20, s, false)!;
        const c = HAT_CELL[stage];
        expect(box.cell).toBe(c);
        expect(box.stage).toBe(stage);
        expect(box.w).toBe((c * s) / ART_SCALE);
        // bottom centre of the box, in canvas units, is the anchor's column boundary and the bottom of its row
        expect(box.x + box.w / 2).toBe(10 + (ax * s) / ART_SCALE);
        expect(box.y + box.w).toBe(20 + ((ay + 1) * s) / ART_SCALE);
      }
    }
    expect(HAT_CELL).toEqual({ baby: 16, adult: 24 });
  });

  it('hatBox mirrors the anchor to F - x when flipped', async () => {
    const { hatAnchor, hatBox } = await fresh();
    for (const [stage, F] of [['baby', 32], ['adult', 48]] as const) {
      for (const id of [3, 6]) { // a neck item and a head hat
        const spot = HATS[id - 1]!.spot;
        const [ax] = hatAnchor('emberfox', stage, 'sleep', spot)!;
        const box = hatBox(id, 'emberfox', stage, 'sleep', 0, 0, 2, true)!;
        expect(box.x + box.w / 2).toBe(((F - ax) * 2) / ART_SCALE);
        expect(box.y).toBe(hatBox(id, 'emberfox', stage, 'sleep', 0, 0, 2, false)!.y);
      }
    }
  });

  it('hatBox is undefined for an unknown hat id or species key', async () => {
    const { hatBox } = await fresh();
    expect(hatBox(0, 'fox', 'baby', 'idle0', 0, 0, 2, false)).toBeUndefined();
    expect(hatBox(HATS.length + 1, 'fox', 'baby', 'idle0', 0, 0, 2, false)).toBeUndefined();
    expect(hatBox(1, 'nope', 'baby', 'idle0', 0, 0, 2, false)).toBeUndefined();
    expect(hatBox(1, 'fox', 'baby', 'idle0', 0, 0, 2, false)).toBeDefined();
  });
});

describe('hat sheets', () => {
  it('a failed hat sheet load resolves preloadHats and drawHat draws nothing', async () => {
    const srcs = stubImage(false);
    const { drawHat, drawHatIcon, preloadHats } = await fresh();
    await expect(preloadHats()).resolves.toBeUndefined();
    expect(srcs.sort()).toEqual(['/sprites/hats-adult.png', '/sprites/hats.png']);
    const { ctx, calls } = fakeCtx();
    drawHat(ctx, 1, 'fox', 'baby', 'idle0', 0, 0, 2, false);
    drawHat(ctx, 1, 'fox', 'adult', 'idle0', 0, 0, 2, true);
    drawHatIcon(ctx, 1, 0, 0, 2);
    expect(calls).toEqual([]);
  });

  it('a loaded sheet draws the hat cell at hatBox, mirrored when flipped', async () => {
    stubImage(true);
    const { drawHat, hatBox, preloadHats } = await fresh();
    await preloadHats();
    const { ctx, calls } = fakeCtx();
    drawHat(ctx, 4, 'fox', 'adult', 'happy', 5, 7, 3, false);
    const box = hatBox(4, 'fox', 'adult', 'happy', 5, 7, 3, false)!;
    expect(calls).toEqual([{ op: 'drawImage', args: [expect.anything(), 3 * 24, 0, 24, 24, box.x, box.y, box.w, box.w] }]);

    const flipped = fakeCtx();
    drawHat(flipped.ctx, 4, 'fox', 'baby', 'happy', 5, 7, 3, true);
    const fb = hatBox(4, 'fox', 'baby', 'happy', 5, 7, 3, true)!;
    expect(flipped.calls.map((c) => c.op)).toEqual(['save', 'translate', 'scale', 'drawImage', 'restore']);
    expect(flipped.calls[1]!.args).toEqual([fb.x + fb.w, fb.y]);
    expect(flipped.calls[2]!.args).toEqual([-1, 1]);
    expect(flipped.calls[3]!.args).toEqual([expect.anything(), 3 * 16, 0, 16, 16, 0, 0, fb.w, fb.w]);
    drawHat(flipped.ctx, 99, 'fox', 'baby', 'idle0', 0, 0, 2, false); // unknown hat: nothing
    expect(flipped.calls).toHaveLength(5);
  });

  it('drawHatIcon draws the adult cell 12 layout px square at scale', async () => {
    stubImage(true);
    const { drawHatIcon, preloadHats } = await fresh();
    await preloadHats();
    const { ctx, calls } = fakeCtx();
    drawHatIcon(ctx, 2, 3, 4, 2);
    drawHatIcon(ctx, 0, 3, 4, 2); // unknown: nothing
    expect(calls).toEqual([{ op: 'drawImage', args: [expect.anything(), 24, 0, 24, 24, 3, 4, 24, 24] }]);
  });
});
