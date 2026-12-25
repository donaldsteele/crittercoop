import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { PNG } from 'pngjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PALETTE } from '../data';
import { recordingCtx } from '../test/recordingCtx';
import { clearPictures, setCanvasFactory } from './soft/softCache';
import { THING_BOX } from './soft/softThings';
import { drawThing, drawTile, preloadWorldArt, type ThingArt } from './worldArt';

// Soft art (Task 3): the world's things are drawn by softThings.ts now, and the two sheets are no longer loaded. Replaced:
// "tileColors maps every role ...", "drawTile and drawThing draw nothing before load", "drawTile paints a tile once per
// season and art ...", "the path keeps its own colours in every season ...", "water and water-edge keep WATER_COLORS in
// every season ..." and the paint half of "the gate is a whole tile ..." (all pinned the tile sheet's recolouring, which is
// gone). The sheets themselves stay on disk until Task 7 removes them, so their checks below stay, with the sheet orders
// (once TILE_ART and THING_ART) kept here.
const TILE_ART = ['grass', 'tuft', 'flowers', 'path', 'bank', 'bank-edge', 'fence-h', 'fence-v', 'water', 'water-edge', 'gate'] as const;
const THING_ART = [
  'house-l', 'house-r', 'tree', 'bush', 'nest', 'board',
  'bed-empty', 'bed-dry', 'bed-growing', 'bed-ripe', 'bush-bare', 'pot', 'toybox', 'bobber', 'ball',
  'fruit-tree', 'fruit-tree-bare', 'stall', 'decor-spot', 'alert',
] as const satisfies readonly ThingArt[];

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
    for (const art of THING_ART) {
      if (art === 'house-l' || art === 'house-r') continue;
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
    for (const art of TILE_ART) drawTile(ctx, art, 0, 0, 'winter');
    expect(ops).toEqual([]);
  });
});

describe('world art sheets (v0.20.0 frames)', () => {
  // this file runs under jsdom, where import.meta.url is not a file URL: resolve from the project root vitest runs in
  const readPng = (path: string): PNG => PNG.sync.read(readFileSync(resolve(process.cwd(), 'public', path)));
  /** sha256 (first 16 hex) of cell `c`'s RGBA bytes, row by row. */
  const digest = (png: PNG, c: number, size: number): string => {
    const h = createHash('sha256');
    for (let y = 0; y < size; y++) h.update(png.data.subarray((y * png.width + c * size) * 4, (y * png.width + (c + 1) * size) * 4));
    return h.digest('hex').slice(0, 16);
  };
  /** Bounding box of a world cell's opaque pixels. */
  const box = (png: PNG, c: number) => {
    let x0 = 64, y0 = 64, x1 = -1, y1 = -1;
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
      if (png.data[(y * png.width + c * 64 + x) * 4 + 3] === 0) continue;
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    }
    return { x0, y0, x1, y1, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  };
  const cellBytes = (png: PNG, c: number): string => Array.from({ length: 64 }, (_, y) => Buffer.from(png.data.subarray((y * png.width + c * 64) * 4, (y * png.width + (c + 1) * 64) * 4)).toString('hex')).join('');

  it('tiles.png and world.png hold every TILE_ART and THING_ART frame', async () => {
    const script = pathToFileURL(resolve(process.cwd(), 'scripts/build-sprites.mjs')).href;
    const { SPECIAL } = (await import(/* @vite-ignore */ script)) as { SPECIAL: Record<string, { frames: string[]; size: number }> };
    expect(TILE_ART.slice(8, 10)).toEqual(['water', 'water-edge']);
    expect(THING_ART.slice(6, 15)).toEqual(['bed-empty', 'bed-dry', 'bed-growing', 'bed-ripe', 'bush-bare', 'pot', 'toybox', 'bobber', 'ball']);
    expect(SPECIAL.tiles).toEqual({ frames: [...TILE_ART], size: 32 });
    expect(SPECIAL.world).toEqual({ frames: [...THING_ART], size: 64 });
    const tiles = readPng('sprites/tiles.png');
    const world = readPng('sprites/world.png');
    expect([tiles.width, tiles.height]).toEqual([TILE_ART.length * 32, 32]);
    expect([world.width, world.height]).toEqual([THING_ART.length * 64, 64]);
  });

  it('the first 8 tile frames and first 6 world frames are unchanged', () => {
    // pinned from public/sprites/{tiles,world}.png as released in v0.19.0, before the v0.20.0 frames were appended
    const tiles = readPng('sprites/tiles.png');
    const world = readPng('sprites/world.png');
    expect(Array.from({ length: 8 }, (_, c) => digest(tiles, c, 32))).toEqual([
      'b0f7d22d9f98d116', '342e7d4847b81792', '319fc19a7d51a858', '8da5ea54d9bf6f0e',
      'fa7ef98221459643', 'c2f61d296774acda', 'f3569c0f470a1920', '9516d03ad4dbad7e',
    ]);
    expect(Array.from({ length: 6 }, (_, c) => digest(world, c, 64))).toEqual([
      '6ccbedc4b1548c22', '0e093f2c9048f8e5', '17b370b8e4d37869', '6a685be66fdcbaa1', 'af3cd136272777b3', 'cd56d77426df7052',
    ]);
  });

  it('the new things fit their spots: beds, pot and toy box one tile wide; bobber and ball small and bottom-centred; every state distinct', async () => {
    const world = readPng('sprites/world.png');
    const at = (k: string): number => THING_ART.indexOf(k as never);
    for (const k of ['bed-empty', 'bed-dry', 'bed-growing', 'bed-ripe', 'pot', 'toybox']) {
      const b = box(world, at(k));
      expect(b.w, `${k} width`).toBeLessThanOrEqual(32);
      expect(b.y1, `${k} stands on the bottom row`).toBe(63);
      expect(b.x0, k).toBeGreaterThanOrEqual(16);
      expect(b.x1, k).toBeLessThanOrEqual(47);
    }
    for (const k of ['bed-empty', 'bed-dry', 'bed-growing', 'bed-ripe']) expect(box(world, at(k)).y0, `${k} sits low in its cell`).toBeGreaterThanOrEqual(32);
    for (const k of ['bobber', 'ball']) {
      const b = box(world, at(k));
      expect(Math.max(b.w, b.h), `${k} size`).toBeLessThanOrEqual(12);
      expect(b.y1, k).toBe(63);
      expect(Math.abs((b.x0 + b.x1) / 2 - 31.5), `${k} centred`).toBeLessThanOrEqual(1);
    }
    const states = ['bed-empty', 'bed-dry', 'bed-growing', 'bed-ripe', 'bush', 'bush-bare'].map((k) => cellBytes(world, at(k)));
    expect(new Set(states).size).toBe(states.length);
    // berries (rose) show on the ripe bed only, and the bare bush has none
    const rose = (k: string): number => {
      let n = 0;
      for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
        const o = (y * world.width + at(k) * 64 + x) * 4;
        if (world.data[o + 3] && `#${Array.from(world.data.subarray(o, o + 3), (v) => v.toString(16).padStart(2, '0')).join('')}` === PALETTE[5]) n++;
      }
      return n;
    };
    expect(rose('bed-ripe')).toBeGreaterThan(10);
    for (const k of ['bed-empty', 'bed-dry', 'bed-growing', 'bush-bare']) expect(rose(k), k).toBe(0);
    expect(rose('bush')).toBeGreaterThan(0);
  });
});

describe('world art sheets (v0.21.0 frames)', () => {
  const readPng = (path: string): PNG => PNG.sync.read(readFileSync(resolve(process.cwd(), 'public', path)));
  const digest = (png: PNG, c: number, size: number): string => {
    const h = createHash('sha256');
    for (let y = 0; y < size; y++) h.update(png.data.subarray((y * png.width + c * size) * 4, (y * png.width + (c + 1) * size) * 4));
    return h.digest('hex').slice(0, 16);
  };
  const box = (png: PNG, c: number) => {
    let x0 = 64, y0 = 64, x1 = -1, y1 = -1;
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
      if (png.data[(y * png.width + c * 64 + x) * 4 + 3] === 0) continue;
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    }
    return { x0, y0, x1, y1, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  };
  /** Count of a world cell's pixels in any of the given PALETTE colours. */
  const count = (png: PNG, c: number, colors: string[]): number => {
    let n = 0;
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
      const o = (y * png.width + c * 64 + x) * 4;
      if (png.data[o + 3] && colors.includes(`#${Array.from(png.data.subarray(o, o + 3), (v) => v.toString(16).padStart(2, '0')).join('')}`)) n++;
    }
    return n;
  };
  const alpha = (png: PNG, c: number): string => Array.from({ length: 64 * 64 }, (_, i) => (png.data[((i >> 6) * png.width + c * 64 + (i & 63)) * 4 + 3] ? '1' : '0')).join('');

  it('tiles.png and world.png hold every frame', async () => {
    const script = pathToFileURL(resolve(process.cwd(), 'scripts/build-sprites.mjs')).href;
    const { SPECIAL } = (await import(/* @vite-ignore */ script)) as { SPECIAL: Record<string, { frames: string[]; size: number }> };
    expect(TILE_ART.slice(10)).toEqual(['gate']);
    expect(THING_ART.slice(15)).toEqual(['fruit-tree', 'fruit-tree-bare', 'stall', 'decor-spot', 'alert']);
    expect(SPECIAL.tiles).toEqual({ frames: [...TILE_ART], size: 32 });
    expect(SPECIAL.world).toEqual({ frames: [...THING_ART], size: 64 });
    const tiles = readPng('sprites/tiles.png');
    const world = readPng('sprites/world.png');
    expect([tiles.width, tiles.height]).toEqual([11 * 32, 32]);
    expect([world.width, world.height]).toEqual([20 * 64, 64]);
  });

  it("old frames' digests are unchanged", () => {
    // pinned from public/sprites/{tiles,world}.png as released in v0.20.0, before the v0.21.0 frames were appended
    const tiles = readPng('sprites/tiles.png');
    const world = readPng('sprites/world.png');
    expect(Array.from({ length: 10 }, (_, c) => digest(tiles, c, 32))).toEqual([
      'b0f7d22d9f98d116', '342e7d4847b81792', '319fc19a7d51a858', '8da5ea54d9bf6f0e', 'fa7ef98221459643',
      'c2f61d296774acda', 'f3569c0f470a1920', '9516d03ad4dbad7e', '34c6b2b929f44e7c', '6923dfa98fe9b615',
    ]);
    expect(Array.from({ length: 15 }, (_, c) => digest(world, c, 64))).toEqual([
      '6ccbedc4b1548c22', '0e093f2c9048f8e5', '17b370b8e4d37869', '6a685be66fdcbaa1', 'af3cd136272777b3',
      'cd56d77426df7052', '3b903974624dc56d', 'bccd52e06de4aa4e', 'f84cb8262a165219', 'e9641609f5a0c949',
      '1bbb97626786c069', '1db61e22ae6c1bb1', '5ff9c9c045d70369', 'bb78c86b17f5b4e0', 'cce7eef133db9ba5',
    ]);
  });

  it('fruit-tree has rose/orange fruit pixels and fruit-tree-bare has none', async () => {
    const world = readPng('sprites/world.png');
    const at = (k: string): number => THING_ART.indexOf(k as never);
    const fruit = [PALETTE[5]!, PALETTE[4]!];
    expect(count(world, at('fruit-tree'), [PALETTE[5]!]), 'rose fruit').toBeGreaterThan(20);
    expect(count(world, at('fruit-tree'), [PALETTE[4]!]), 'orange fruit').toBeGreaterThan(20);
    expect(count(world, at('fruit-tree-bare'), fruit)).toBe(0);
    // the same tree: one silhouette, and the size of today's tree, standing on the bottom row
    expect(alpha(world, at('fruit-tree-bare'))).toBe(alpha(world, at('fruit-tree')));
    const tree = box(world, at('tree'));
    for (const k of ['fruit-tree', 'fruit-tree-bare']) {
      const b = box(world, at(k));
      expect(b.y1, k).toBe(63);
      expect(Math.abs(b.w - tree.w), `${k} width`).toBeLessThanOrEqual(6);
      expect(Math.abs(b.h - tree.h), `${k} height`).toBeLessThanOrEqual(6);
    }
    // and it is not today's tree
    expect(alpha(world, at('fruit-tree'))).not.toBe(alpha(world, at('tree')));
  });

  it('the stall spans two tiles; the decor spot and the alert are small and bottom-centred', async () => {
    const world = readPng('sprites/world.png');
    const at = (k: string): number => THING_ART.indexOf(k as never);
    const stall = box(world, at('stall'));
    expect(stall.w).toBeGreaterThanOrEqual(56);
    expect(stall.y1).toBe(63);
    expect(count(world, at('stall'), [PALETTE[5]!]), 'striped awning').toBeGreaterThan(40);
    expect(count(world, at('stall'), [PALETTE[2]!]), 'striped awning').toBeGreaterThan(40);
    for (const [k, max] of [['decor-spot', 24], ['alert', 16]] as const) {
      const b = box(world, at(k));
      expect(Math.max(b.w, b.h), `${k} size`).toBeLessThanOrEqual(max);
      expect(b.y1, k).toBe(63);
      expect(Math.abs((b.x0 + b.x1) / 2 - 31.5), `${k} centred`).toBeLessThanOrEqual(1);
    }
  });

  it('the gate is a whole tile', () => {
    const tiles = readPng('sprites/tiles.png');
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) expect(tiles.data[(y * tiles.width + 10 * 32 + x) * 4 + 3], `gate ${x},${y}`).toBe(255);
  });
});
