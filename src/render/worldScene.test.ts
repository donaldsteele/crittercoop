import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { Egg } from '../core/types';

const log: unknown[][] = [];
/** Whether the context drew smooth when each egg was drawn. */
const eggSmoothing: unknown[] = [];

// Soft art (Task 3): things draw through drawSoftThing (feet-centre and season) instead of worldArt's 64 px sheet cells.
vi.mock('./soft/softThings', () => ({
  drawSoftThing: (_ctx: unknown, art: string, cx: number, feetY: number, season?: string) => { log.push(['thing', art, cx, feetY, season]); },
  drawNestFront: (_ctx: unknown, cx: number, feetY: number, season?: string) => { log.push(['front', cx, feetY, season]); },
}));
vi.mock('./decorArt', () => ({
  drawDecor: (_ctx: unknown, id: number, x: number, y: number, p: number, size: number) => { log.push(['decor', id, x, y, p, size]); },
}));
vi.mock('./petRenderer', () => ({
  drawEgg: (ctx: CanvasRenderingContext2D, egg: Egg, x: number, y: number, base: number, t: number) => {
    log.push(['egg', egg.id, x, y, base, t]);
    eggSmoothing.push(ctx.imageSmoothingEnabled);
  },
}));
vi.mock('./soft/softGround', () => ({
  drawGround: (_ctx: unknown, cam: unknown, view: unknown, season: unknown, area: { key: string }) => { log.push(['ground', cam, view, season, area.key]); },
}));
vi.mock('./soft/softLight', () => ({
  drawLight: (_ctx: unknown, view: unknown, season: unknown) => { log.push(['light', view, season]); },
}));

const { decorSpotSprites, decorSprites, drawWorldFrame, thingSprites } = await import('./worldScene');
const { BED_THINGS, BUSH_THINGS, POND_THING, YARD_DECOR_TILES, YARD_THINGS } = await import('../world/yard');
const { AREAS } = await import('../world/area');

/** A stub context recording drawImage and fillRect. */
const stubCtx = () => ({ imageSmoothingEnabled: true, drawImage: (...a: unknown[]) => log.push(['img', ...a]), fillRect: (...a: unknown[]) => log.push(['rect', ...a]) }) as unknown as CanvasRenderingContext2D;

const egg = (id: string, incubating: boolean): Egg => ({ id, speciesId: 1, parents: [], hatchSeed: 1, origin: 'starter', incubating, arrivedAt: 0 } as unknown as Egg);

beforeEach(() => {
  log.length = 0;
  eggSmoothing.length = 0;
});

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

  // Replaced (soft art phase 3, task 6): "drawWorldFrame draws the pixel-art sprites crisp, and gives the smooth canvas
  // back". Every sprite is a soft picture blitted unscaled, so the frame no longer touches the smoothing.
  test('drawWorldFrame leaves the smoothing as it found it, for the sprites and after', () => {
    const ctx = stubCtx();
    let sets = 0;
    const watched = new Proxy(ctx, { set(t, k, v) { if (k === 'imageSmoothingEnabled') sets++; (t as unknown as Record<string | symbol, unknown>)[k] = v; return true; } });
    let during: boolean | undefined;
    drawWorldFrame(watched, { x: 0, y: 0 }, { w: 360, h: 640 }, 'summer', [{ feet: 1, draw: (g) => { during = g.imageSmoothingEnabled; } }]);
    expect(during).toBe(true);
    expect(sets).toBe(0);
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
      // the nest's front goes over its eggs, once, and only when it has any
      expect(log.filter((c) => c[0] === 'front')).toHaveLength(log.some((c) => c[0] === 'egg') ? 1 : 0);
      return log.filter((c) => c[0] === 'egg');
    };
    expect(count([])).toHaveLength(0);
    expect(count([egg('x', false)])).toHaveLength(0);
    const two = count([egg('a', true), egg('x', false), egg('b', true)]);
    expect(two.map((c) => c[1])).toEqual(['a', 'b']);
    expect(two.every((c) => c[4] === 2 && c[5] === 1000)).toBe(true);
    expect(count(['a', 'b', 'c', 'd', 'e', 'f'].map((id) => egg(id, true)))).toHaveLength(4);
    expect(count(['a', 'b', 'c', 'd', 'e'].map((id) => egg(id, true)))).toHaveLength(4);
    // Replaced (soft art, Task 3): the house drew as two sheet cells, house-l and house-r. It is one draw now, its feet-centre
    // on its footprint's bottom centre.
    const house = YARD_THINGS.find((t) => t.kind === 'house')!;
    const drawnHouse = log.filter((c) => c[0] === 'thing' && String(c[1]).startsWith('house'));
    const cx = (house.tx + house.w / 2) * 32, feet = (house.ty + house.h) * 32;
    expect(drawnHouse).toEqual([['thing', 'house', cx, feet, undefined]]);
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
    // Replaced (soft art, Task 3): was the 64 px cell's top-left, ((b.tx + 0.5) * 32 - 32, (b.ty + 1) * 32 - 64); now the
    // same spot as the feet-centre drawSoftThing takes.
    expect(log).toEqual([['thing', 'bed-growing', (b.tx + 0.5) * 32, (b.ty + 1) * 32, undefined]]);
    for (const id of ['pot', 'toybox'] as const) {
      const t = YARD_THINGS.find((x) => x.kind === id)!;
      expect(drawn(t)).toEqual([id]);
    }
  });

  test('thingSprites draws every thing in the season its state names, and nothing for the pond', () => {
    const sp = thingSprites(YARD_THINGS, { x: 5, y: -7 }, [], 0, { bed: () => 'ripe', bushReady: () => true, season: 'winter' });
    for (const s of sp) s.draw(stubCtx());
    const things = log.filter((c) => c[0] === 'thing');
    expect(things).toHaveLength(YARD_THINGS.length - 1);
    expect(things.every((c) => c[4] === 'winter')).toBe(true);
    YARD_THINGS.filter((t) => t.kind !== 'pond').forEach((t, i) => {
      expect(things[i]!.slice(2, 4), t.id).toEqual([(t.tx + t.w / 2) * 32 - 5, (t.ty + t.h) * 32 + 7]);
    });
  });

  // Replaced (soft art, Task 7): this pinned the eggs drawing crisp (smoothing forced off, then given back), which the pixel
  // eggs needed. Soft eggs are pictures blitted unscaled, so the nest no longer touches the smoothing. Changed (Task 7 fix):
  // the eggs sit 6 px lower, down in the bowl (was feet - 44: art placement, not behaviour), and the nest's front is drawn
  // over them; their x spacing is as it was.
  test('the eggs sit down in the nest, its front over them, and the nest leaves the smoothing as it found it', () => {
    const nest = YARD_THINGS.find((t) => t.kind === 'nest')!;
    const sp = thingSprites([nest], { x: 0, y: 0 }, [egg('a', true), egg('b', true)], 0);
    const ctx = stubCtx();
    let sets = 0;
    const watched = new Proxy(ctx, { set(t, k, v) { if (k === 'imageSmoothingEnabled') sets++; (t as unknown as Record<string | symbol, unknown>)[k] = v; return true; } });
    sp[0]!.draw(watched);
    const cx = (nest.tx + nest.w / 2) * 32, feet = (nest.ty + nest.h) * 32;
    expect(log).toEqual([
      ['thing', 'nest', cx, feet, undefined],
      ['egg', 'a', cx - 16 - 5, feet - 38, 2, 0],
      ['egg', 'b', cx - 16 + 5, feet - 38, 2, 0],
      ['front', cx, feet, undefined],
    ]);
    expect(eggSmoothing).toEqual([true, true]);
    expect(sets).toBe(0);
    expect(ctx.imageSmoothingEnabled).toBe(true);
    // in the state's season, from the camera; four eggs keep their 10 px spacing
    log.length = 0;
    const four = thingSprites([nest], { x: 3, y: -4 }, ['a', 'b', 'c', 'd'].map((id) => egg(id, true)), 0, { bed: () => 'empty', bushReady: () => true, season: 'winter' });
    four[0]!.draw(stubCtx());
    expect(log).toEqual([
      ['thing', 'nest', cx - 3, feet + 4, 'winter'],
      ...[-15, -5, 5, 15].map((dx, i) => ['egg', 'abcd'[i], cx - 3 - 16 + dx, feet + 4 - 38, 2, 0]),
      ['front', cx - 3, feet + 4, 'winter'],
    ]);
    // a puddleguin's egg sits 2 px higher (softEggNestLift 6 of its 32 px), so the front leaves its feet and puddle showing
    log.length = 0;
    const puddle = { ...egg('p', true), speciesId: 17 } as Egg;
    thingSprites([nest], { x: 0, y: 0 }, [egg('a', true), puddle], 0)[0]!.draw(stubCtx());
    expect(log.filter((c) => c[0] === 'egg').map((c) => c[3])).toEqual([feet - 38, feet - 40]);
  });

  test("decorSpotSprites puts a pebble ring on each empty spot, at its tile's bottom centre, sorting at the tile's top", () => {
    const cam = { x: 3, y: 4 };
    const sp = decorSpotSprites([{ slot: 1, decorId: 2 }], cam);
    expect(sp).toHaveLength(YARD_DECOR_TILES.length - 1);
    for (const s of sp) s.draw(stubCtx());
    const free = YARD_DECOR_TILES.filter((_, slot) => slot !== 1);
    expect(sp.map((s) => s.feet)).toEqual(free.map((t) => t.ty * 32));
    expect(log).toEqual(free.map((t) => ['thing', 'decor-spot', t.tx * 32 + 16 - 3, (t.ty + 1) * 32 - 4, undefined]));
  });
});
