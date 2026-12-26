import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KEEPER_HAIRSTYLES, KEEPER_HAIR_COLORS, KEEPER_SHIRTS, KEEPER_SKINS, PALETTE } from '../data';
import type { KeeperLook } from '../core/types';
import type { Facing } from '../world/grid';
import { recordingCtx } from '../test/recordingCtx';
import { clearPictures, pictureCount, setCanvasFactory } from './soft/softCache';
import { HAIR_COLORS, KEEPER_BLOCKS, KEEPER_HEAD_DY, SHIRT_COLORS, SKIN_HEX, SKIN_SHADE_HEX, drawKeeper, preloadKeeperArt } from './keeperArt';

const FACINGS: readonly Facing[] = ['down', 'up', 'right', 'left'];
const FRAMES = [0, 1, 2] as const;
const LOOK: KeeperLook = { skin: 2, hair: 1, hairColor: 3, shirt: 4 };

/** No canvas at all, so drawKeeper paints straight onto the context it is given. */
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

/** The keeper drawn straight onto a recording context (no canvas), its box's top-left at (10, 20) at block size p. */
function drawn(look: KeeperLook, facing: Facing, frame: 0 | 1 | 2, p = 2) {
  const rec = recordingCtx();
  drawKeeper(rec.ctx, look, 10, 20, p, facing, frame);
  return rec;
}

beforeEach(() => {
  clearPictures();
  setCanvasFactory(noCanvas);
});
afterEach(() => {
  setCanvasFactory(undefined);
  clearPictures();
  vi.unstubAllGlobals();
});

describe('keeper art', () => {
  it('the option colour tables have one row per keeper option', () => {
    expect(KEEPER_BLOCKS).toBe(24);
    expect(SKIN_HEX).toEqual(['#f6d3b8', '#dfa77e', '#a8683f', '#5e3a24']);
    expect(SKIN_HEX).toHaveLength(KEEPER_SKINS.length);
    expect(SKIN_SHADE_HEX).toHaveLength(KEEPER_SKINS.length);
    // each shade is darker than its skin, and still lighter than the plum outline
    const lum = (hex: string) => [1, 3, 5].reduce((s, i, k) => s + parseInt(hex.slice(i, i + 2), 16) * [0.299, 0.587, 0.114][k]!, 0);
    SKIN_HEX.forEach((hex, i) => {
      expect(lum(SKIN_SHADE_HEX[i]!)).toBeLessThan(lum(hex));
      expect(lum(SKIN_SHADE_HEX[i]!)).toBeGreaterThan(lum(PALETTE[0]!));
    });
    expect(HAIR_COLORS).toEqual([[1, 14], [14, 3], [4, 7], [7, 8], [15, 2], [13, 6]]);
    expect(HAIR_COLORS).toHaveLength(KEEPER_HAIR_COLORS.length);
    expect(SHIRT_COLORS).toEqual([5, 9, 7, 11, 13, 4]);
    expect(SHIRT_COLORS).toHaveLength(KEEPER_SHIRTS.length);
    expect(KEEPER_HAIRSTYLES).toHaveLength(4);
    expect(KEEPER_HEAD_DY).toEqual([0, 1, 1]);
  });

  it('preloadKeeperArt resolves at once and loads nothing: the keeper is drawn, not a sheet', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    await expect(preloadKeeperArt()).resolves.toBeUndefined();
    expect(fetch).not.toHaveBeenCalled();
    // drawn at once, before or without any preload
    expect(drawn(LOOK, 'down', 0).ops.filter((o) => o[0] === 'fill').length).toBeGreaterThan(0);
  });

  it('every skin, hairstyle, hair colour, shirt, facing and frame draws inside the keeper\'s box', () => {
    const size = KEEPER_BLOCKS * 2;
    for (let skin = 0; skin < KEEPER_SKINS.length; skin++) for (let hair = 0; hair < KEEPER_HAIRSTYLES.length; hair++)
      for (let hairColor = 0; hairColor < KEEPER_HAIR_COLORS.length; hairColor++) for (let shirt = 0; shirt < KEEPER_SHIRTS.length; shirt++)
        for (const facing of FACINGS) for (const frame of FRAMES) {
          const { ops, bounds } = drawn({ skin, hair, hairColor, shirt }, facing, frame);
          const where = `${skin} ${hair} ${hairColor} ${shirt} ${facing} ${frame}`;
          if (!ops.some((o) => o[0] === 'fill')) expect.fail(`no fill: ${where}`);
          const b = bounds()!;
          if (b.x0 < 10 || b.y0 < 20 || b.x1 > 10 + size || b.y1 > 20 + size) expect.fail(`outside the box: ${where} ${JSON.stringify(b)}`);
        }
  });

  it('paints each option in its own colours', () => {
    const used = (look: KeeperLook): string =>
      JSON.stringify(drawn(look, 'down', 0).ops.filter((o) => (o[0] === 'set' && o[1] === 'fillStyle') || o[0] === 'addColorStop'));
    for (let skin = 0; skin < KEEPER_SKINS.length; skin++) {
      const u = used({ ...LOOK, skin });
      expect(u).toContain(SKIN_HEX[skin]);
      expect(u).toContain(SKIN_SHADE_HEX[skin]);
    }
    for (let hairColor = 0; hairColor < KEEPER_HAIR_COLORS.length; hairColor++) expect(used({ ...LOOK, hairColor })).toContain(PALETTE[HAIR_COLORS[hairColor]![0]]);
    for (let shirt = 0; shirt < KEEPER_SHIRTS.length; shirt++) expect(used({ ...LOOK, shirt })).toContain(PALETTE[SHIRT_COLORS[shirt]!]);
  });

  it('the four hairstyles record different shapes for the same facing', () => {
    for (const facing of FACINGS) {
      const shapes = KEEPER_HAIRSTYLES.map((_, hair) => geometry(drawn({ ...LOOK, hair }, facing, 0).ops));
      expect(new Set(shapes).size, facing).toBe(KEEPER_HAIRSTYLES.length);
    }
  });

  it('left is right mirrored: its bounds reflect about the box\'s centre line', () => {
    for (let hair = 0; hair < KEEPER_HAIRSTYLES.length; hair++) for (const frame of FRAMES) {
      const r = drawn({ ...LOOK, hair }, 'right', frame).bounds()!;
      const l = drawn({ ...LOOK, hair }, 'left', frame).bounds()!;
      const centre = 10 + KEEPER_BLOCKS; // the box is 2 × KEEPER_BLOCKS px wide at p = 2
      expect(l.x0).toBeCloseTo(2 * centre - r.x1, 6);
      expect(l.x1).toBeCloseTo(2 * centre - r.x0, 6);
      expect(l.y0).toBeCloseTo(r.y0, 6);
      expect(l.y1).toBeCloseTo(r.y1, 6);
    }
  });

  it('frames 1 and 2 differ from frame 0 and from each other', () => {
    for (const facing of FACINGS) {
      const [stand, one, two] = FRAMES.map((f) => geometry(drawn(LOOK, facing, f).ops));
      expect(one, facing).not.toBe(stand);
      expect(two, facing).not.toBe(stand);
      expect(two, facing).not.toBe(one);
    }
  });

  it('an out-of-range look records exactly what option 0 everywhere records, and does not throw', () => {
    const zero: KeeperLook = { skin: 0, hair: 0, hairColor: 0, shirt: 0 };
    for (const facing of FACINGS) for (const frame of FRAMES) {
      const want = JSON.stringify(drawn(zero, facing, frame).ops);
      expect(JSON.stringify(drawn({ skin: 9, hair: 9, hairColor: 9, shirt: 9 }, facing, frame).ops)).toBe(want);
      expect(JSON.stringify(drawn({ skin: -1, hair: 1.5, hairColor: Number.NaN, shirt: 6 }, facing, frame).ops)).toBe(want);
    }
    // an out-of-range frame stands
    expect(JSON.stringify(drawn(zero, 'down', 7 as 0).ops)).toBe(JSON.stringify(drawn(zero, 'down', 0).ops));
  });

  it('caches one unscaled picture per look, facing, frame, size and density; a caller on another canvas passes its density', () => {
    const made: [number, number][] = [];
    setCanvasFactory((w, h) => (made.push([w, h]), recordingCanvas(w, h)));
    vi.stubGlobal('devicePixelRatio', 2);
    const rec = recordingCtx();
    // the world: p 2, the screen's soft density
    drawKeeper(rec.ctx, LOOK, 10, 20, 2, 'right', 1);
    drawKeeper(rec.ctx, LOOK, 30, 40, 2, 'right', 1);
    expect(made).toEqual([[96, 96]]);
    expect(rec.ops.filter((o) => o[0] === 'drawImage').map((o) => o.slice(2))).toEqual([[10, 20, 48, 48], [30, 40, 48, 48]]);
    // the keeper previews (creator, Settings): p 6, 144 CSS px, at the screen's soft density: 288 backing px on a
    // dpr-2 phone, blitted at 144, so the browser never scales it
    drawKeeper(rec.ctx, LOOK, 0, 0, 6, 'down', 2, 2);
    expect(made[1]).toEqual([288, 288]);
    expect(rec.ops.filter((o) => o[0] === 'drawImage').at(-1)!.slice(2)).toEqual([0, 0, 144, 144]);
    // and 144 backing px on a dpr-1 screen
    vi.stubGlobal('devicePixelRatio', 1);
    drawKeeper(rec.ctx, LOOK, 0, 0, 6, 'down', 2);
    expect(made[2]).toEqual([144, 144]);
    expect(rec.ops.filter((o) => o[0] === 'drawImage').at(-1)!.slice(2)).toEqual([0, 0, 144, 144]);
    // a gallery canvas of density 1
    drawKeeper(rec.ctx, LOOK, 0, 0, 2, 'right', 1, 1);
    expect(made[3]).toEqual([48, 48]);
    expect(pictureCount()).toBe(4);
  });
});
