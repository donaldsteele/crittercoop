import { afterEach, describe, expect, it, vi } from 'vitest';
import { HATS, SPECIES } from '../data';
import { HAT_ANCHORS } from '../data/hatAnchors';
import { recordingCtx } from '../test/recordingCtx';
import { ADULT_SIZE, ART_SCALE, BABY_SIZE } from './sprites';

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

// The pixel hats (the old sheets) are kept until the sheets are retired: drawPixelHat and drawPixelHatIcon draw them.
// Every species now has soft art, so drawHat and drawHatIcon draw the soft hats (see the soft hats tests below).
describe('hat sheets', () => {
  it('a failed hat sheet load resolves preloadHats and the pixel hats draw nothing', async () => {
    const srcs = stubImage(false);
    const { drawPixelHat, drawPixelHatIcon, preloadHats } = await fresh();
    await expect(preloadHats()).resolves.toBeUndefined();
    expect(srcs.sort()).toEqual(['/sprites/hats-adult.png', '/sprites/hats.png']);
    const { ctx, calls } = fakeCtx();
    drawPixelHat(ctx, 1, 'fox', 'baby', 'idle0', 0, 0, 2, false);
    drawPixelHat(ctx, 1, 'fox', 'adult', 'idle0', 0, 0, 2, true);
    drawPixelHatIcon(ctx, 1, 0, 0, 2);
    expect(calls).toEqual([]);
  });

  it('a loaded sheet draws the hat cell at hatBox, mirrored when flipped', async () => {
    stubImage(true);
    const { drawPixelHat: drawHat, hatBox, preloadHats } = await fresh();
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

  it('drawPixelHatIcon draws the adult cell 12 layout px square at scale', async () => {
    stubImage(true);
    const { drawPixelHatIcon: drawHatIcon, preloadHats } = await fresh();
    await preloadHats();
    const { ctx, calls } = fakeCtx();
    drawHatIcon(ctx, 2, 3, 4, 2);
    drawHatIcon(ctx, 0, 3, 4, 2); // unknown: nothing
    expect(calls).toEqual([{ op: 'drawImage', args: [expect.anything(), 24, 0, 24, 24, 3, 4, 24, 24] }]);
  });
});

/** A canvas stand-in whose 2D context records (and draws nothing), so pictures can be made in jsdom. */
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
/** The ops with each picture named by the order it first appears, so two drawings of the same pictures compare equal. */
const named = (ops: unknown[][]): unknown[][] => {
  const seen: unknown[] = [];
  return ops.map((o) => o.map((v) => (typeof v === 'object' && v !== null && 'getContext' in v ? `picture ${seen.includes(v) ? seen.indexOf(v) : seen.push(v) - 1}` : v)));
};

describe('soft hats', () => {
  it('drawHat draws a soft species\' hat with softHats in the pet\'s square (its stage\'s side × s), with or without the sheets', async () => {
    for (const ok of [false, true]) {
      stubImage(ok);
      const { drawHat, preloadHats } = await fresh();
      const { setCanvasFactory } = await import('./soft/softCache');
      const { drawSoftHat } = await import('./soft/softHats');
      setCanvasFactory(recordingCanvas);
      await preloadHats();
      for (const [id, key, stage, frame, flip] of [[4, 'fox', 'adult', 'happy', false], [5, 'owl', 'baby', 'idle0', true], [10, 'slime', 'adult', 'sleep', true], [3, 'bogalotl', 'baby', 'sad', false]] as const) {
        const got = canvasCtx(2), want = canvasCtx(2);
        drawHat(got.ctx, id, key, stage, frame, 5, 7, 3, flip);
        expect(drawSoftHat(want.ctx, id, key, stage, frame, 5, 7, (stage === 'adult' ? ADULT_SIZE : BABY_SIZE) * 3, flip)).toBe(true);
        expect(got.ops.filter((o) => o[0] === 'drawImage'), `${key} ${stage}`).toHaveLength(1);
        expect(named(got.ops), `${key} ${stage}`).toEqual(named(want.ops));
      }
      setCanvasFactory(undefined);
    }
  });

  it('drawHat draws nothing for an unknown hat id (0, 23, 99, NaN) on any species, or for an unknown species', async () => {
    stubImage(true);
    const { drawHat, preloadHats } = await fresh();
    const { setCanvasFactory } = await import('./soft/softCache');
    setCanvasFactory(recordingCanvas);
    await preloadHats();
    const rec = canvasCtx(2);
    for (const id of [0, 23, 99, NaN]) for (const s of SPECIES) for (const stage of ['baby', 'adult'] as const) drawHat(rec.ctx, id, s.key, stage, 'idle0', 0, 0, 2, false);
    drawHat(rec.ctx, 1, 'nope', 'adult', 'idle0', 0, 0, 2, false);
    expect(rec.ops).toEqual([]);
    setCanvasFactory(undefined);
  });

  it('drawHatIcon draws the soft icon in the 12 layout px square at scale; an unknown id draws nothing', async () => {
    stubImage(false);
    const { drawHatIcon } = await fresh();
    const { setCanvasFactory } = await import('./soft/softCache');
    const { drawSoftHatIcon } = await import('./soft/softHats');
    setCanvasFactory(recordingCanvas);
    const got = canvasCtx(2), want = canvasCtx(2);
    drawHatIcon(got.ctx, 2, 3, 4, 2);
    for (const id of [0, 23, 99, NaN]) drawHatIcon(got.ctx, id, 3, 4, 2);
    drawSoftHatIcon(want.ctx, 2, 3, 4, 24);
    expect(got.ops.filter((o) => o[0] === 'drawImage')).toHaveLength(1);
    expect(named(got.ops)).toEqual(named(want.ops));
    const [, , x, y, w, h] = got.ops.find((o) => o[0] === 'drawImage')! as [string, unknown, number, number, number, number];
    expect([x, y, w, h]).toEqual([3, 4, 24, 24]);
    setCanvasFactory(undefined);
  });
});
