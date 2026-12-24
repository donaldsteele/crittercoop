import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PALETTE, ROLE_ORDER } from '../data';
import type { SeasonKey } from '../data';
import type { IndexedSprite } from './sprites';
import { SEASON_LOOKS, yardLook } from './scenery';

type Mod = typeof import('./worldArt');

/** A context that records every drawImage call. */
function fakeCtx() {
  const calls: unknown[][] = [];
  const ctx = { imageSmoothingEnabled: true, drawImage: (...args: unknown[]) => { calls.push(args); } };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
}

const sheet = (size: number, frames: number): IndexedSprite => ({ w: size, h: size, frames: Array.from({ length: frames }, () => new Uint8Array(size * size).fill(2)) });

/**
 * A fresh copy of the module. When `loaded`, the tile sheet decodes as a hand-built sheet, the things sheet as a stub
 * image, and paintFrame returns a tagged stand-in.
 */
async function load(loaded: boolean) {
  vi.resetModules();
  const paintFrame = vi.fn((_s: IndexedSprite, frame: number, form: { colors: unknown }, _pattern: { pixels: unknown }) => ({ frame, colors: form.colors }));
  if (loaded) {
    vi.doMock('./sprites', async (orig) => ({ ...(await orig<typeof import('./sprites')>()), decodeSpriteSheet: async (url: string, w: number) => (url === '/sprites/tiles.png' ? sheet(w, 8) : undefined) }));
    vi.doMock('./recolor', async (orig) => ({ ...(await orig<typeof import('./recolor')>()), paintFrame }));
    vi.stubGlobal('Image', class { src = ''; decode = () => Promise.resolve(); });
  }
  const mod: Mod = await import('./worldArt');
  await mod.preloadWorldArt();
  return { mod, paintFrame };
}

beforeEach(() => { vi.resetModules(); });
afterEach(() => { vi.unstubAllGlobals(); vi.doUnmock('./sprites'); vi.doUnmock('./recolor'); });

describe('world art', () => {
  it('tileColors maps every role to a PALETTE index for each season; winter ground is PALETTE[2]', async () => {
    const { mod } = await load(false);
    for (const season of [...Object.keys(SEASON_LOOKS), undefined] as (SeasonKey | undefined)[]) {
      const c = mod.tileColors(season);
      const look = yardLook(season);
      expect(Object.keys(c).sort()).toEqual([...ROLE_ORDER].sort());
      for (const role of ROLE_ORDER) expect(Number.isInteger(c[role]) && c[role] >= 0 && c[role] < PALETTE.length, `${season} ${role}`).toBe(true);
      expect([c.outline, PALETTE[c.main], PALETTE[c.light], PALETTE[c.accent], PALETTE[c.eye], PALETTE[c.shine], PALETTE[c.pattern], PALETTE[c.extra]])
        .toEqual([0, look.ground, look.tuft, look.hill, look.petals[0], look.haze, look.petals[1], look.heart]);
    }
    expect(mod.tileColors('winter').main).toBe(2);
    expect(mod.tileColors(undefined)).toEqual(mod.tileColors('summer'));
  });

  it('drawTile and drawThing draw nothing before load', async () => {
    vi.resetModules();
    const fresh: Mod = await import('./worldArt');
    const { ctx, calls } = fakeCtx();
    for (const art of fresh.TILE_ART) fresh.drawTile(ctx, art, 0, 0, 'winter');
    for (const art of fresh.THING_ART) fresh.drawThing(ctx, art, 0, 0);
    expect(calls).toEqual([]);
    // a failed load (jsdom images never decode) still resolves, and still draws nothing
    const { mod } = await load(false);
    for (const art of mod.TILE_ART) mod.drawTile(ctx, art, 0, 0);
    for (const art of mod.THING_ART) mod.drawThing(ctx, art, 0, 0);
    expect(calls).toEqual([]);
  });

  it('drawTile paints a tile once per season and art, at 32 × 32; drawThing draws its 64 px cell', async () => {
    const { mod, paintFrame } = await load(true);
    const { ctx, calls } = fakeCtx();
    mod.drawTile(ctx, 'path', 10, 20, 'autumn');
    mod.drawTile(ctx, 'path', 42, 20, 'autumn');
    mod.drawTile(ctx, 'path', 42, 20, 'winter');
    mod.drawTile(ctx, 'fence-v', 0, 0);
    expect(paintFrame).toHaveBeenCalledTimes(3);
    expect(paintFrame.mock.calls[0]![1]).toBe(mod.TILE_ART.indexOf('path'));
    expect(paintFrame.mock.calls[0]![2].colors).toEqual(mod.tileColors('autumn'));
    expect(paintFrame.mock.calls[0]![3]).toMatchObject({ pixels: [] });
    expect(paintFrame.mock.calls[2]![1]).toBe(7);
    expect(calls.map((c) => c.slice(1))).toEqual([[10, 20, 32, 32], [42, 20, 32, 32], [42, 20, 32, 32], [0, 0, 32, 32]]);
    expect(calls[0]![0]).toBe(calls[1]![0]);
    expect(calls[2]![0]).not.toBe(calls[1]![0]);
    calls.length = 0;
    mod.drawThing(ctx, 'nest', 5, 6);
    expect(calls[0]!.slice(1)).toEqual([4 * 64, 0, 64, 64, 5, 6, 64, 64]);
  });
});
