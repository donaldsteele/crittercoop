import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SeasonKey } from '../../data/seasons';
import { fillCtx } from '../../test/fillCtx';
import { recordingCtx } from '../../test/recordingCtx';
import { clearPictures, pictureCount, setCanvasFactory } from './softCache';
import { SMOKE_FROM, SOFT_THINGS, THING_BOX, drawNestFront, drawSoftThing, softThingBytes, softThingPicture, softThingReady, type SoftThing } from './softThings';

const SEASONS: readonly (SeasonKey | undefined)[] = [undefined, 'spring', 'summer', 'autumn', 'winter'];

/** No canvas at all, so drawSoftThing paints straight onto the context it is given. */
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

/** Paints one thing straight onto a recording context with its feet-centre at (200, 300). */
function painted(art: SoftThing, season?: SeasonKey) {
  const rec = recordingCtx();
  drawSoftThing(rec.ctx, art, 200, 300, season);
  return rec;
}

beforeEach(() => clearPictures());
afterEach(() => {
  setCanvasFactory(undefined);
  clearPictures();
});

describe('SOFT_THINGS and THING_BOX', () => {
  it('list every soft thing once, each with a box', () => {
    expect(SOFT_THINGS).toEqual([
      'house', 'tree', 'bush', 'bush-bare', 'nest', 'board', 'bed-empty', 'bed-dry', 'bed-growing', 'bed-ripe', 'pot', 'toybox',
      'bobber', 'ball', 'fruit-tree', 'fruit-tree-bare', 'stall', 'decor-spot', 'alert', 'note',
    ]);
    expect(Object.keys(THING_BOX).sort()).toEqual([...SOFT_THINGS].sort());
    for (const art of SOFT_THINGS) {
      const b = THING_BOX[art];
      expect(b.w > 0 && b.h > 0, art).toBe(true);
      expect(b.foot >= 0 && b.foot < b.h, art).toBe(true);
    }
  });

  it('keep each thing within its size limit, so nothing covers what it should not', () => {
    for (const art of ['bed-empty', 'bed-dry', 'bed-growing', 'bed-ripe', 'pot', 'toybox'] as const) expect(THING_BOX[art].w, art).toBeLessThanOrEqual(48);
    for (const art of ['tree', 'fruit-tree', 'fruit-tree-bare'] as const) {
      expect(THING_BOX[art].w, art).toBeLessThanOrEqual(72);
      expect(THING_BOX[art].h, art).toBeLessThanOrEqual(96);
    }
    expect(THING_BOX.house.w).toBeLessThanOrEqual(150);
    for (const [art, most] of [['bobber', 12], ['ball', 12], ['decor-spot', 24], ['alert', 16], ['note', 32]] as const) {
      expect(Math.max(THING_BOX[art].w, THING_BOX[art].h), art).toBeLessThanOrEqual(most);
    }
  });
});

describe('drawSoftThing', () => {
  for (const art of SOFT_THINGS) {
    it(`${art}: paints in every season, inside its box`, () => {
      setCanvasFactory(noCanvas);
      const box = THING_BOX[art];
      for (const season of SEASONS) {
        const { ops, bounds } = painted(art, season);
        expect(ops.filter((o) => o[0] === 'fill').length, `${art} ${season}`).toBeGreaterThan(0);
        const b = bounds()!;
        const where = `${art} ${season}: ${JSON.stringify(b)}`;
        expect(b.x0, where).toBeGreaterThanOrEqual(200 - box.w / 2);
        expect(b.x1, where).toBeLessThanOrEqual(200 + box.w / 2);
        expect(b.y0, where).toBeGreaterThanOrEqual(300 - (box.h - box.foot));
        expect(b.y1, where).toBeLessThanOrEqual(300 + box.foot);
      }
    });
  }

  it('draws each state pair as different shapes, not only different colours, in every season', () => {
    setCanvasFactory(noCanvas);
    for (const season of SEASONS) {
      const shapes = (art: SoftThing): string => geometry(painted(art, season).ops);
      expect(shapes('bush'), `${season}`).not.toBe(shapes('bush-bare'));
      expect(shapes('fruit-tree'), `${season}`).not.toBe(shapes('fruit-tree-bare'));
      const beds = (['bed-empty', 'bed-dry', 'bed-growing', 'bed-ripe'] as const).map(shapes);
      expect(new Set(beds).size, `${season}`).toBe(4);
    }
  });

  it('gives crowns blossom in spring and snow in winter, warm leaves in autumn, and snow on the roofs', () => {
    setCanvasFactory(noCanvas);
    const shapes = (art: SoftThing, season?: SeasonKey): string => geometry(painted(art, season).ops);
    const all = (art: SoftThing, season?: SeasonKey): string => JSON.stringify(painted(art, season).ops);
    for (const art of ['tree', 'bush', 'fruit-tree'] as const) {
      expect(shapes(art, 'spring'), art).not.toBe(shapes(art, 'summer'));
      expect(shapes(art, 'winter'), art).not.toBe(shapes(art, 'summer'));
      expect(all(art, 'autumn'), art).not.toBe(all(art, 'summer'));
    }
    for (const art of ['house', 'board', 'stall'] as const) expect(shapes(art, 'winter'), art).not.toBe(shapes(art, 'summer'));
    // seasons off is summer
    for (const art of SOFT_THINGS) expect(all(art, undefined), art).toBe(all(art, 'summer'));
  });

  it('blits one cached picture, unscaled, with its feet-centre at (cx, feetY)', () => {
    setCanvasFactory(recordingCanvas);
    const { ctx, ops } = recordingCtx();
    drawSoftThing(ctx, 'tree', 132, 264);
    drawSoftThing(ctx, 'tree', 10, 20, 'summer');
    const b = THING_BOX.tree;
    expect(ops).toEqual([
      ['drawImage', expect.anything(), 132 - b.w / 2, 264 - (b.h - b.foot), b.w, b.h],
      ['drawImage', expect.anything(), 10 - b.w / 2, 20 - (b.h - b.foot), b.w, b.h],
    ]);
    // the same picture both times: seasons off is summer's
    expect(ops[1]![1]).toBe(ops[0]![1]);
    expect(pictureCount()).toBe(1);
  });

  it('keeps one picture for a thing that looks the same all year, and one per season for a tree', () => {
    setCanvasFactory(recordingCanvas);
    const { ctx } = recordingCtx();
    for (const season of SEASONS) drawSoftThing(ctx, 'ball', 0, 0, season);
    expect(pictureCount()).toBe(1);
    for (const season of SEASONS) drawSoftThing(ctx, 'tree', 0, 0, season);
    expect(pictureCount()).toBe(5);
  });
});

describe('the states players tell apart', () => {
  /** The bush's berry red (paintBush). */
  const BERRY = '#e2456f';
  const fills = (art: SoftThing, season?: SeasonKey): unknown[] =>
    painted(art, season).ops.filter((o) => o[0] === 'set' && o[1] === 'fillStyle').map((o) => o[2]);

  it('a ripe bed is not a growing one, and a bare bush paints no berry colour', () => {
    setCanvasFactory(noCanvas);
    for (const season of SEASONS) {
      expect(geometry(painted('bed-ripe', season).ops), `${season}`).not.toBe(geometry(painted('bed-growing', season).ops));
      expect(fills('bush', season), `${season}`).toContain(BERRY);
      expect(fills('bush-bare', season), `${season}`).not.toContain(BERRY);
    }
  });
});

describe('softThingPicture and a density of its own', () => {
  it('drawSoftThing paints and blits at the density it is given, the screen soft density by default', () => {
    setCanvasFactory(recordingCanvas);
    const { ctx, ops } = recordingCtx();
    drawSoftThing(ctx, 'ball', 100.2, 50, undefined, 3);
    drawSoftThing(ctx, 'ball', 100.2, 50);
    const [a, b] = ops.filter((o) => o[0] === 'drawImage') as [unknown[], unknown[]];
    const box = THING_BOX.ball;
    expect((a[1] as HTMLCanvasElement).width).toBe(box.w * 3);
    expect(a.slice(2)).toEqual([Math.round((100.2 - box.w / 2) * 3) / 3, 50 - (box.h - box.foot), box.w, box.h]);
    expect((b[1] as HTMLCanvasElement).width).toBe(box.w);
  });

  it('softThingPicture is the picture drawSoftThing blits, and softThingReady says when it is kept or cannot be made', () => {
    setCanvasFactory(recordingCanvas);
    expect(softThingReady('tree', 'winter', 2)).toBe(false);
    const pic = softThingPicture('tree', 'winter', 2);
    expect(softThingReady('tree', 'winter', 2)).toBe(true);
    expect(softThingReady('tree', 'summer', 2)).toBe(false);
    expect(softThingBytes('tree', 2)).toBe(pic!.width * pic!.height * 4);
    const { ctx, ops } = recordingCtx();
    drawSoftThing(ctx, 'tree', 0, 0, 'winter', 2);
    expect(ops[0]![1]).toBe(pic);
    setCanvasFactory(noCanvas);
    expect(softThingPicture('bush', 'winter', 2)).toBeUndefined();
    expect(softThingReady('bush', 'winter', 2)).toBe(true); // nothing to wait for
  });
});

describe('drawNestFront', () => {
  it("blits one cached picture of the nest's box, unscaled, on the nest's own spot: one per season, none being summer", () => {
    setCanvasFactory(recordingCanvas);
    const { ctx, ops } = recordingCtx();
    drawSoftThing(ctx, 'nest', 132.3, 264);
    drawNestFront(ctx, 132.3, 264);
    drawNestFront(ctx, 10, 20, 'summer');
    drawNestFront(ctx, 10, 20, 'winter');
    const b = THING_BOX.nest;
    const at = (cx: number, feet: number) => [Math.round(cx - b.w / 2), feet - (b.h - b.foot), b.w, b.h]; // snapped at density 1
    expect(ops.map((o) => o.slice(2))).toEqual([at(132.3, 264), at(132.3, 264), at(10, 20), at(10, 20)]);
    const [nest, front, summer, winter] = ops.map((o) => o[1]);
    expect(front).not.toBe(nest);
    expect(summer).toBe(front);
    expect(winter).not.toBe(front);
    expect((front as HTMLCanvasElement).width).toBe((nest as HTMLCanvasElement).width);
    expect(pictureCount()).toBe(4); // the nest's and the front's in summer, the nest's and the front's in winter
    // alone, the front makes the nest's own picture, which it is drawn from
    clearPictures();
    drawNestFront(ctx, 0, 0, 'autumn');
    expect(pictureCount()).toBe(2);
  });

  it("without pictures, is the nest's own art painted into a clip, in every season", () => {
    setCanvasFactory(noCanvas);
    for (const season of SEASONS) {
      const nest = painted('nest', season).ops;
      const rec = recordingCtx();
      drawNestFront(rec.ctx, 200, 300, season);
      // the nest painted under drawPicture's save/translate and paintSoftThing's save/translate ... restore, restore
      const own = JSON.stringify(nest.slice(4, -2)).slice(1, -1);
      const front = JSON.stringify(rec.ops);
      expect(front.includes(own), `${season}`).toBe(true);
      const clips = rec.ops.findIndex((o) => o[0] === 'clip');
      expect(clips, `${season}`).toBeGreaterThan(-1);
      expect(JSON.stringify(rec.ops.slice(0, clips)).length, 'the clip comes before the art').toBeLessThan(front.indexOf(own));
    }
  });

  it("covers the nest's front rim and the bowl in front of where its eggs sit, not the bowl's back nor anything past the straw", () => {
    setCanvasFactory(noCanvas);
    for (const season of SEASONS) {
      const front = fillCtx(), nest = fillCtx();
      drawNestFront(front.ctx, 0, 0, season);
      drawSoftThing(nest.ctx, 'nest', 0, 0, season);
      // the front rim, and the bowl's front where the eggs' bottoms are (the eggs rest at y = -6)
      for (const [x, y] of [[0, -2], [0, -7], [-15, -7], [15, -7], [-25, -6], [25, -6]] as const) expect(front.paintedAt(x, y), `${season} ${x},${y}`).toBe(true);
      // the bowl's back and the rim behind it, where the eggs show
      for (const [x, y] of [[0, -12], [0, -16], [-15, -13], [15, -13], [0, -20]] as const) expect(front.paintedAt(x, y), `${season} ${x},${y}`).toBe(false);
      // the nest's ground shadow is not painted again (it would darken twice), nor anything the nest does not paint
      expect(nest.paintedAt(30, 4)).toBe(true);
      expect(front.paintedAt(30, 4)).toBe(false);
      for (let x = -36; x <= 36; x += 1.5) {
        for (let y = -30; y <= 10; y += 0.5) if (front.paintedAt(x, y)) expect(nest.paintedAt(x, y), `${season} ${x},${y}`).toBe(true);
      }
    }
  });
});

describe('SMOKE_FROM', () => {
  it("every smoke point lies inside its thing's box (from the feet-centre: across -w/2..w/2, up h - foot, down foot)", () => {
    const entries = Object.entries(SMOKE_FROM) as [SoftThing, { x: number; y: number }][];
    expect(entries.length).toBeGreaterThan(0);
    for (const [art, p] of entries) {
      const b = THING_BOX[art];
      expect(Math.abs(p.x), `${art} x`).toBeLessThanOrEqual(b.w / 2);
      expect(p.y, `${art} y`).toBeGreaterThanOrEqual(-(b.h - b.foot));
      expect(p.y, `${art} y`).toBeLessThanOrEqual(b.foot);
    }
  });
});
