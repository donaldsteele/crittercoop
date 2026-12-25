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
vi.mock('./soft/softGround', () => ({
  drawGround: (_ctx: unknown, cam: unknown, view: unknown, season: unknown, area: { key: string }) => { log.push(['ground', cam, view, season, area.key]); },
}));
vi.mock('./soft/softLight', () => ({
  drawLight: (_ctx: unknown, view: unknown, season: unknown) => { log.push(['light', view, season]); },
}));

const { decorSprites, drawWorldFrame, thingSprites } = await import('./worldScene');
const { BED_THINGS, BUSH_THINGS, POND_THING, YARD_DECOR_TILES, YARD_THINGS } = await import('../world/yard');
const { AREAS } = await import('../world/area');

/** A stub context recording drawImage and fillRect. */
const stubCtx = () => ({ imageSmoothingEnabled: true, drawImage: (...a: unknown[]) => log.push(['img', ...a]), fillRect: (...a: unknown[]) => log.push(['rect', ...a]) }) as unknown as CanvasRenderingContext2D;

const egg = (id: string, incubating: boolean): Egg => ({ id, speciesId: 1, parents: [], hatchSeed: 1, origin: 'starter', incubating, arrivedAt: 0 } as unknown as Egg);

beforeEach(() => { log.length = 0; });

describe('world scene', () => {
  // Replaced (soft art, Task 2): the two drawYardTiles tile-count tests and "drawWorldFrame draws tiles first, then sprites
  // by feet y". The ground is one cached picture now (softGround.test.ts covers the view past the map); this pins the order.
  test('drawWorldFrame draws the ground, then the sprites by feet (a tie keeps list order), then the light', () => {
    const sprites = [
      { feet: 300, draw: () => { log.push(['s', 'c']); } },
      { feet: 100, draw: () => { log.push(['s', 'a']); } },
      { feet: 200, draw: () => { log.push(['s', 'b1']); } },
      { feet: 200, draw: () => { log.push(['s', 'b2']); } },
    ];
    const cam = { x: 10, y: -82 }, view = { w: 360, h: 740 };
    drawWorldFrame(stubCtx(), cam, view, 'autumn', sprites, AREAS.meadow);
    expect(log).toEqual([
      ['ground', cam, view, 'autumn', 'meadow'],
      ['s', 'a'], ['s', 'b1'], ['s', 'b2'], ['s', 'c'],
      ['light', view, 'autumn'],
    ]);
    log.length = 0;
    drawWorldFrame(stubCtx(), cam, view, undefined, []);
    expect(log).toEqual([['ground', cam, view, undefined, 'yard'], ['light', view, undefined]]);
  });

  test('drawWorldFrame draws the pixel-art sprites crisp, and gives the smooth canvas back', () => {
    const ctx = stubCtx();
    let during: boolean | undefined;
    drawWorldFrame(ctx, { x: 0, y: 0 }, { w: 360, h: 640 }, 'summer', [{ feet: 1, draw: (g) => { during = g.imageSmoothingEnabled; } }]);
    expect(during).toBe(false);
    expect(ctx.imageSmoothingEnabled).toBe(true);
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
