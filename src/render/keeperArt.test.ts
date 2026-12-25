import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KEEPER_HAIRSTYLES, KEEPER_HAIR_COLORS, KEEPER_SHIRTS, KEEPER_SKINS, PALETTE } from '../data';
import type { KeeperLook } from '../core/types';
import type { IndexedSprite } from './sprites';

type Mod = typeof import('./keeperArt');

/** A context that records draw calls and transforms, in order. */
function fakeCtx() {
  const calls: { op: string; args: unknown[] }[] = [];
  const rec = (op: string) => (...args: unknown[]) => { calls.push({ op, args }); };
  const ctx = { imageSmoothingEnabled: true, drawImage: rec('drawImage'), save: rec('save'), restore: rec('restore'), translate: rec('translate'), scale: rec('scale') };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
}

const sheet = (url: string, size: number, frames: number): IndexedSprite & { url: string } => ({
  url, w: size, h: size, frames: Array.from({ length: frames }, () => new Uint8Array(size * size)),
});

interface Painted { url: string; frame: number; colors: readonly (string | null)[] }

/** A fresh copy of the module; when `loaded`, both sheets decode as hand-built sheets and paintColors returns a tagged stand-in. */
async function load(loaded: boolean) {
  vi.resetModules();
  const paintColors = vi.fn((s: IndexedSprite & { url: string }, frame: number, colors: readonly (string | null)[]): Painted => ({ url: s.url, frame, colors }));
  vi.doMock('./recolor', async (orig) => ({ ...(await orig<typeof import('./recolor')>()), paintColors }));
  if (loaded) {
    vi.doMock('./sprites', async (orig) => ({
      ...(await orig<typeof import('./sprites')>()),
      decodeSpriteSheet: async (url: string, w: number) => sheet(url, w, url.endsWith('keeper-hair.png') ? 12 : 9),
    }));
  }
  const mod: Mod = await import('./keeperArt');
  await mod.preloadKeeperArt();
  return { mod, paintColors };
}

const LOOK: KeeperLook = { skin: 2, hair: 1, hairColor: 3, shirt: 4 };
const drawn = (calls: { op: string; args: unknown[] }[]) => calls.filter((c) => c.op === 'drawImage').map((c) => c.args[0] as Painted);

beforeEach(() => { vi.resetModules(); });
afterEach(() => { vi.unstubAllGlobals(); vi.doUnmock('./sprites'); vi.doUnmock('./recolor'); });

describe('keeper art', () => {
  it('the option colour tables have one row per keeper option', async () => {
    const { mod } = await load(false);
    expect(mod.KEEPER_BLOCKS).toBe(24);
    expect(mod.SKIN_HEX).toEqual(['#f6d3b8', '#dfa77e', '#a8683f', '#5e3a24']);
    expect(mod.SKIN_HEX).toHaveLength(KEEPER_SKINS.length);
    expect(mod.SKIN_SHADE_HEX).toHaveLength(KEEPER_SKINS.length);
    // each shade is darker than its skin, and still lighter than the plum outline
    const lum = (hex: string) => [1, 3, 5].reduce((s, i, k) => s + parseInt(hex.slice(i, i + 2), 16) * [0.299, 0.587, 0.114][k]!, 0);
    mod.SKIN_HEX.forEach((hex, i) => {
      expect(lum(mod.SKIN_SHADE_HEX[i]!)).toBeLessThan(lum(hex));
      expect(lum(mod.SKIN_SHADE_HEX[i]!)).toBeGreaterThan(lum(PALETTE[0]!));
    });
    expect(mod.HAIR_COLORS).toEqual([[1, 14], [14, 3], [4, 7], [7, 8], [15, 2], [13, 6]]);
    expect(mod.HAIR_COLORS).toHaveLength(KEEPER_HAIR_COLORS.length);
    expect(mod.SHIRT_COLORS).toEqual([5, 9, 7, 11, 13, 4]);
    expect(mod.SHIRT_COLORS).toHaveLength(KEEPER_SHIRTS.length);
    expect(KEEPER_HAIRSTYLES).toHaveLength(4);
    expect(mod.KEEPER_HEAD_DY).toEqual([0, 1, 1]);
  });

  it('drawKeeper draws body then hair; left mirrors the side frame; an out-of-range look draws option 0; nothing before load', async () => {
    // nothing before load, and nothing after a failed load
    vi.resetModules();
    const before: Mod = await import('./keeperArt');
    const { ctx: c0, calls: k0 } = fakeCtx();
    before.drawKeeper(c0, LOOK, 0, 0, 2, 'down', 0);
    expect(k0).toEqual([]);
    const failed = await load(false);
    failed.mod.drawKeeper(c0, LOOK, 0, 0, 2, 'down', 0);
    expect(k0).toEqual([]);

    const { mod, paintColors } = await load(true);
    const { ctx, calls } = fakeCtx();
    // down, frame 0: body frame 0, then hair frame (long = 1) × 3 + down
    mod.drawKeeper(ctx, LOOK, 10, 20, 2, 'down', 0);
    expect(calls.map((c) => c.op)).toEqual(['drawImage', 'drawImage']);
    const [body, hair] = drawn(calls);
    expect([body!.url, body!.frame, hair!.url, hair!.frame]).toEqual(['/sprites/keeper.png', 0, '/sprites/keeper-hair.png', 3]);
    expect(calls[0]!.args.slice(1)).toEqual([10, 20, 48, 48]);
    expect(calls[1]!.args.slice(1)).toEqual([10, 20, 48, 48]);
    // body colours: outline, shirt, skin hex, trousers, eyes, shine, skin shade, shoes; hair: outline, main, light
    expect(body!.colors[0]).toBeNull();
    expect(body!.colors.slice(1, 4)).toEqual([PALETTE[0], PALETTE[13], '#a8683f']);
    expect(body!.colors[7]).toBe(mod.SKIN_SHADE_HEX[2]);
    expect(hair!.colors).toEqual([null, PALETTE[0], PALETTE[7], PALETTE[8]]);

    // a step: the hair drops with the head, KEEPER_HEAD_DY art px (p / ART_SCALE canvas px each)
    calls.length = 0;
    mod.drawKeeper(ctx, LOOK, 10, 20, 4, 'up', 2);
    expect(drawn(calls).map((d) => d.frame)).toEqual([5, 4]);
    expect(calls[0]!.args.slice(1)).toEqual([10, 20, 96, 96]);
    expect(calls[1]!.args.slice(1)).toEqual([10, 22, 96, 96]);

    // right is the side frame as drawn; left is the same frames mirrored
    calls.length = 0;
    mod.drawKeeper(ctx, LOOK, 10, 20, 2, 'right', 1);
    expect(calls.map((c) => c.op)).toEqual(['drawImage', 'drawImage']);
    const right = drawn(calls);
    expect(right.map((d) => d.frame)).toEqual([7, 5]);
    calls.length = 0;
    mod.drawKeeper(ctx, LOOK, 10, 20, 2, 'left', 1);
    expect(calls.map((c) => c.op)).toEqual(['save', 'translate', 'scale', 'drawImage', 'drawImage', 'restore']);
    expect(calls[1]!.args).toEqual([58, 20]);
    expect(calls[2]!.args).toEqual([-1, 1]);
    expect(drawn(calls)).toEqual(right);
    expect(calls[3]!.args.slice(1)).toEqual([0, 0, 48, 48]);
    expect(calls[4]!.args.slice(1)).toEqual([0, 1, 48, 48]);

    // painted canvases are cached per look and frame
    expect(drawn(calls)[0]).toBe(right[0]);
    const paints = paintColors.mock.calls.length;
    mod.drawKeeper(ctx, LOOK, 0, 0, 3, 'left', 1);
    expect(paintColors.mock.calls.length).toBe(paints);

    // out of range: every field falls back to option 0
    calls.length = 0;
    mod.drawKeeper(ctx, { skin: 9, hair: -1, hairColor: 1.5, shirt: 6 }, 0, 0, 2, 'down', 0);
    const zero = drawn(calls);
    calls.length = 0;
    mod.drawKeeper(ctx, { skin: 0, hair: 0, hairColor: 0, shirt: 0 }, 0, 0, 2, 'down', 0);
    expect(drawn(calls)).toEqual(zero);
    expect(zero[0]!.colors.slice(2, 4)).toEqual([PALETTE[5], '#f6d3b8']);
    expect(zero[1]!.frame).toBe(0);
  });
});
