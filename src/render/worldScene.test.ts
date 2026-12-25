import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { Egg } from '../core/types';

const log: unknown[][] = [];

vi.mock('./worldArt', () => ({
  drawTile: (_ctx: unknown, art: string, x: number, y: number, season?: string) => { log.push(['tile', art, x, y, season]); },
  drawThing: (_ctx: unknown, art: string, x: number, y: number) => { log.push(['thing', art, x, y]); },
}));
vi.mock('./decorArt', () => ({
  drawDecor: (_ctx: unknown, id: number, x: number, y: number, p: number, size: number) => { log.push(['decor', id, x, y, p, size]); },
}));
vi.mock('./petRenderer', () => ({
  drawEgg: (_ctx: unknown, egg: Egg, x: number, y: number, base: number, t: number) => { log.push(['egg', egg.id, x, y, base, t]); },
}));

const { decorSprites, drawWorldFrame, drawYardTiles, thingSprites } = await import('./worldScene');
const { BED_THINGS, BUSH_THINGS, POND_THING, YARD_DECOR_TILES, YARD_LEGEND, YARD_ROWS, YARD_THINGS } = await import('../world/yard');

/** A stub context recording drawImage and fillRect. */
const stubCtx = () => ({ imageSmoothingEnabled: true, drawImage: (...a: unknown[]) => log.push(['img', ...a]), fillRect: (...a: unknown[]) => log.push(['rect', ...a]) }) as unknown as CanvasRenderingContext2D;

const egg = (id: string, incubating: boolean): Egg => ({ id, speciesId: 1, parents: [], hatchSeed: 1, origin: 'starter', incubating, arrivedAt: 0 } as unknown as Egg);

beforeEach(() => { log.length = 0; });

describe('world scene', () => {
  test('drawYardTiles draws only the tiles meeting a 360×640 view at camera (100, 0), with grass past the map', () => {
    drawYardTiles(stubCtx(), { x: 100, y: 0 }, { w: 360, h: 640 }, 'winter');
    const tiles = log.filter((c) => c[0] === 'tile');
    expect(tiles).toHaveLength(12 * 20); // tx 3..14, rows 0..19 (18 and 19 are past the bottom fence)
    const seen = new Set(tiles.map((c) => `${c[2]},${c[3]}`));
    for (let ty = 0; ty < 20; ty++) for (let tx = 3; tx <= 14; tx++) {
      const x = tx * 32 - 100, y = ty * 32;
      expect(seen.has(`${x},${y}`), `${tx},${ty}`).toBe(true);
      const call = tiles.find((c) => c[2] === x && c[3] === y)!;
      expect(call[1]).toBe(ty < 18 ? YARD_LEGEND[YARD_ROWS[ty]![tx]!]!.art : 'grass');
      expect(call[4]).toBe('winter');
    }
  });

  test('drawYardTiles covers the whole view with grass beyond the fence when the camera looks past every edge', () => {
    // A 360×740 phone over the 768×576 yard, centred: 82 px of view above the fence and below it.
    const cam = { x: -100, y: -82 };
    const view = { w: 1000, h: 740 };
    drawYardTiles(stubCtx(), cam, view, 'summer');
    const tiles = log.filter((c) => c[0] === 'tile');
    const cols = Math.ceil((cam.x + view.w) / 32) - Math.floor(cam.x / 32);
    const rows = Math.ceil((cam.y + view.h) / 32) - Math.floor(cam.y / 32);
    expect(tiles).toHaveLength(cols * rows);
    // Every view pixel row and column is under some tile.
    const xs = tiles.map((c) => c[2] as number), ys = tiles.map((c) => c[3] as number);
    expect(Math.min(...xs)).toBeLessThanOrEqual(0);
    expect(Math.min(...ys)).toBeLessThanOrEqual(0);
    expect(Math.max(...xs) + 32).toBeGreaterThanOrEqual(view.w);
    expect(Math.max(...ys) + 32).toBeGreaterThanOrEqual(view.h);
    for (const c of tiles) {
      const tx = ((c[2] as number) + cam.x) / 32, ty = ((c[3] as number) + cam.y) / 32;
      const inside = tx >= 0 && ty >= 0 && tx < 24 && ty < 18;
      expect(c[1], `${tx},${ty}`).toBe(inside ? YARD_LEGEND[YARD_ROWS[ty]![tx]!]!.art : 'grass');
      expect(c[4]).toBe('summer');
    }
  });

  test('drawWorldFrame draws tiles first, then sprites by feet y', () => {
    const sprites = [
      { feet: 300, draw: () => { log.push(['s', 'c']); } },
      { feet: 100, draw: () => { log.push(['s', 'a']); } },
      { feet: 200, draw: () => { log.push(['s', 'b1']); } },
      { feet: 200, draw: () => { log.push(['s', 'b2']); } },
    ];
    drawWorldFrame(stubCtx(), { x: 0, y: 0 }, { w: 768, h: 576 }, undefined, sprites);
    const firstSprite = log.findIndex((c) => c[0] === 's');
    expect(log.slice(0, firstSprite).every((c) => c[0] === 'tile')).toBe(true);
    expect(firstSprite).toBe(24 * 18);
    expect(log.slice(firstSprite).map((c) => c[1])).toEqual(['a', 'b1', 'b2', 'c']);
  });

  test('decorSprites puts slot 2 bottom-centre on its tile and slot 0 at 18 blocks; [] for undefined and []', () => {
    expect(decorSprites(undefined, { x: 0, y: 0 })).toEqual([]);
    expect(decorSprites([], { x: 0, y: 0 })).toEqual([]);
    const cam = { x: 50, y: 20 };
    const sp = decorSprites([{ slot: 2, decorId: 5 }, { slot: 0, decorId: 7 }], cam);
    expect(sp).toHaveLength(2);
    const t2 = YARD_DECOR_TILES[2]!, t0 = YARD_DECOR_TILES[0]!;
    expect(sp[0]!.feet).toBe((t2.ty + 1) * 32);
    expect(sp[1]!.feet).toBe((t0.ty + 1) * 32);
    for (const s of sp) s.draw(stubCtx());
    expect(log).toEqual([
      ['decor', 5, t2.tx * 32 + 16 - 12 - 50, (t2.ty + 1) * 32 - 24 - 20, 2, 24],
      ['decor', 7, t0.tx * 32 + 16 - 18 - 50, (t0.ty + 1) * 32 - 36 - 20, 2, 36],
    ]);
  });

  test('thingSprites draws one egg per incubating egg in the nest, at most 4', () => {
    const count = (eggs: Egg[]) => {
      log.length = 0;
      const sp = thingSprites(YARD_THINGS, { x: 0, y: 0 }, eggs, 1000);
      expect(sp).toHaveLength(YARD_THINGS.length);
      sp.forEach((s, i) => expect(s.feet).toBe((YARD_THINGS[i]!.ty + YARD_THINGS[i]!.h) * 32));
      for (const s of sp) s.draw(stubCtx());
      return log.filter((c) => c[0] === 'egg');
    };
    expect(count([])).toHaveLength(0);
    const two = count([egg('a', true), egg('x', false), egg('b', true)]);
    expect(two.map((c) => c[1])).toEqual(['a', 'b']);
    expect(two.every((c) => c[4] === 2 && c[5] === 1000)).toBe(true);
    expect(count(['a', 'b', 'c', 'd', 'e', 'f'].map((id) => egg(id, true)))).toHaveLength(4);
    // the house draws both halves side by side, its bottom centre on its footprint's
    const house = YARD_THINGS.find((t) => t.kind === 'house')!;
    const halves = log.filter((c) => c[0] === 'thing' && String(c[1]).startsWith('house'));
    const cx = (house.tx + house.w / 2) * 32, feet = (house.ty + house.h) * 32;
    expect(halves).toEqual([['thing', 'house-l', cx - 64, feet - 64], ['thing', 'house-r', cx, feet - 64]]);
  });

  test('a ripe bed draws bed-ripe, a searched bush draws bush-bare', () => {
    const kinds = ['empty', 'dry', 'ripe'] as const;
    const state = { bed: (slot: number) => kinds[slot]!, bushReady: (slot: number) => slot !== 2 };
    const sp = thingSprites(YARD_THINGS, { x: 0, y: 0 }, [], 0, state);
    const drawn = (thing: (typeof YARD_THINGS)[number]) => {
      log.length = 0;
      sp[YARD_THINGS.indexOf(thing)]!.draw(stubCtx());
      return log.filter((c) => c[0] === 'thing').map((c) => c[1]);
    };
    expect(BED_THINGS.map(drawn)).toEqual([['bed-empty'], ['bed-dry'], ['bed-ripe']]);
    expect(BUSH_THINGS.map(drawn)).toEqual([['bush'], ['bush'], ['bush-bare'], ['bush'], ['bush']]);
    expect(drawn(POND_THING)).toEqual([]);
    const grow = thingSprites(BED_THINGS, { x: 0, y: 0 }, [], 0, { bed: () => 'growing', bushReady: () => false });
    log.length = 0;
    grow[0]!.draw(stubCtx());
    const b = BED_THINGS[0]!;
    expect(log).toEqual([['thing', 'bed-growing', (b.tx + 0.5) * 32 - 32, (b.ty + 1) * 32 - 64]]);
    for (const id of ['pot', 'toybox'] as const) {
      const t = YARD_THINGS.find((x) => x.kind === id)!;
      expect(drawn(t)).toEqual([id]);
    }
  });
});
