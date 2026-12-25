import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SeasonKey } from '../../data/seasons';
import { recordingCtx } from '../../test/recordingCtx';
import { AREAS, type Area } from '../../world/area';
import { TILE, type Pt } from '../../world/grid';
import { clearPictures, setCanvasFactory } from './softCache';
import { rgba, shade, softLook } from './softKit';
import { GRASS_PATCH, drawGround, inPolygon, paintGround, pathBlobs, waterBlobs } from './softGround';

const AREA_LIST: readonly Area[] = [AREAS.yard, AREAS.meadow, AREAS.orchard];
const SEASONS: readonly (SeasonKey | undefined)[] = [undefined, 'spring', 'summer', 'autumn', 'winter'];

/** A canvas stand-in whose 2D context records (and draws nothing), so pictures can be made in jsdom. */
function recordingCanvas(w: number, h: number): HTMLCanvasElement {
  const { ctx } = recordingCtx();
  return { width: w, height: h, getContext: () => ctx } as unknown as HTMLCanvasElement;
}

/** No canvas at all (jsdom has no 2D context; this says so without its warning). */
const noCanvas = (): undefined => undefined;

/** The calls as data: gradient stubs carry fresh functions, which JSON leaves out. */
const asData = (ops: unknown[][]): string => JSON.stringify(ops);

/** The centres of the tiles whose legend entry passes `pick`. */
function centres(area: Area, pick: (e: { art: string; open: boolean }) => boolean): Pt[] {
  const out: Pt[] = [];
  area.rows.forEach((row, ty) => [...row].forEach((ch, tx) => {
    if (pick(area.legend[ch]!)) out.push({ x: tx * TILE + TILE / 2, y: ty * TILE + TILE / 2 });
  }));
  return out;
}

const inAny = (p: Pt, polys: readonly (readonly Pt[])[]): boolean => polys.some((poly) => inPolygon(p, poly));

/** The largest turn, in degrees, between one edge of a closed polygon and the next. */
function sharpestTurn(poly: readonly Pt[]): number {
  let worst = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[(i + poly.length - 1) % poly.length]!, b = poly[i]!, c = poly[(i + 1) % poly.length]!;
    const t1 = Math.atan2(b.y - a.y, b.x - a.x), t2 = Math.atan2(c.y - b.y, c.x - b.x);
    let d = Math.abs(t2 - t1);
    if (d > Math.PI) d = 2 * Math.PI - d;
    worst = Math.max(worst, (d * 180) / Math.PI);
  }
  return worst;
}

beforeEach(() => clearPictures());
afterEach(() => {
  setCanvasFactory(undefined);
  clearPictures();
});

describe('inPolygon', () => {
  it('is true inside a square and false outside it', () => {
    const sq = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }];
    expect(inPolygon({ x: 5, y: 5 }, sq)).toBe(true);
    expect(inPolygon({ x: 15, y: 5 }, sq)).toBe(false);
    expect(inPolygon({ x: 5, y: -1 }, sq)).toBe(false);
  });
});

describe('pathBlobs and waterBlobs', () => {
  it('make one polygon per connected run: the Yard one path and one pond, the Meadow two stubs, the Orchard one', () => {
    expect(pathBlobs(AREAS.yard)).toHaveLength(1);
    expect(waterBlobs(AREAS.yard)).toHaveLength(1);
    expect(pathBlobs(AREAS.meadow)).toHaveLength(2);
    expect(waterBlobs(AREAS.meadow)).toHaveLength(0);
    expect(pathBlobs(AREAS.orchard)).toHaveLength(1);
    expect(waterBlobs(AREAS.orchard)).toHaveLength(0);
  });

  for (const area of AREA_LIST) {
    it(`${area.key}: every path tile's centre is inside a path blob`, () => {
      const blobs = pathBlobs(area);
      for (const c of centres(area, (e) => e.art === 'path')) expect(inAny(c, blobs), `${c.x},${c.y}`).toBe(true);
    });

    it(`${area.key}: every water tile's centre is inside a water blob`, () => {
      const blobs = waterBlobs(area);
      for (const c of centres(area, (e) => e.art === 'water' || e.art === 'water-edge')) expect(inAny(c, blobs), `${c.x},${c.y}`).toBe(true);
    });

    it(`${area.key}: no open tile but path, and no gate tile, has its centre in the water`, () => {
      const blobs = waterBlobs(area);
      for (const c of centres(area, (e) => e.open && e.art !== 'path')) expect(inAny(c, blobs), `${c.x},${c.y}`).toBe(false);
      for (const c of centres(area, (e) => e.art === 'gate')) expect(inAny(c, blobs), `${c.x},${c.y}`).toBe(false);
    });

    it(`${area.key}: the blobs are smooth, with no tile corner (no turn sharper than 30 degrees)`, () => {
      for (const poly of [...pathBlobs(area), ...waterBlobs(area)]) {
        expect(poly.length).toBeGreaterThan(12);
        expect(sharpestTurn(poly)).toBeLessThan(30);
      }
    });
  }
});

describe('paintGround', () => {
  for (const area of AREA_LIST) {
    for (const season of SEASONS) {
      it(`${area.key} in ${season ?? 'seasons off'}: fills, and stays within the area grown by 16 px`, () => {
        for (const factory of [noCanvas, recordingCanvas]) {
          setCanvasFactory(factory);
          const { ctx, ops, bounds } = recordingCtx();
          paintGround(ctx, area, softLook(season));
          expect(ops.some((o) => o[0] === 'fill' || o[0] === 'fillRect')).toBe(true);
          const b = bounds()!;
          expect(b.x0).toBeGreaterThanOrEqual(-16);
          expect(b.y0).toBeGreaterThanOrEqual(-16);
          expect(b.x1).toBeLessThanOrEqual(area.px.w + 16);
          expect(b.y1).toBeLessThanOrEqual(area.px.h + 16);
        }
      });
    }
  }

  for (const area of AREA_LIST) {
    it(`${area.key}: paints nothing but the grass patch outside the area, so the grass beyond joins on with no band or step`, () => {
      setCanvasFactory(recordingCanvas);
      for (const season of SEASONS) {
        const { ctx, bounds } = recordingCtx();
        // the grass is blits of the patch picture, the same as the grass beyond: leave those out, and see where the rest lies
        ctx.drawImage = (() => undefined) as typeof ctx.drawImage;
        paintGround(ctx, area, softLook(season));
        const b = bounds()!;
        expect(b.x0, `${season}`).toBeGreaterThanOrEqual(0);
        expect(b.y0, `${season}`).toBeGreaterThanOrEqual(0);
        expect(b.x1, `${season}`).toBeLessThanOrEqual(area.px.w);
        expect(b.y1, `${season}`).toBeLessThanOrEqual(area.px.h);
      }
    });
  }

  it('adds no mottles of its own over the grass patch, so the grass inside the fence is the grass outside it', () => {
    setCanvasFactory(recordingCanvas);
    for (const season of SEASONS) {
      const look = softLook(season);
      const mottles = new Set([rgba(shade(look.grass[0], 0.22), look.touch === 'snow' ? 0.3 : 0.22), rgba(look.blade[0], look.touch === 'snow' ? 0.07 : 0.13)]);
      const { ctx, ops } = recordingCtx();
      paintGround(ctx, AREAS.yard, look);
      const fills = ops.filter((o) => o[0] === 'set' && o[1] === 'fillStyle').map((o) => o[2]);
      for (const c of fills) expect(mottles.has(c as string), `${season} ${String(c)}`).toBe(false);
    }
  });

  it('records the same calls twice for the same inputs', () => {
    for (const factory of [noCanvas, recordingCanvas]) {
      setCanvasFactory(factory);
      const a = recordingCtx(), b = recordingCtx();
      paintGround(a.ctx, AREAS.meadow, softLook('spring'));
      paintGround(b.ctx, AREAS.meadow, softLook('spring'));
      expect(asData(b.ops)).toBe(asData(a.ops));
    }
  });

  it('paints no flower colour in winter', () => {
    setCanvasFactory(noCanvas);
    const flowers = new Set(softLook('summer').flowers);
    for (const area of AREA_LIST) {
      const { ctx, ops } = recordingCtx();
      paintGround(ctx, area, softLook('winter'));
      const fills = ops.filter((o) => o[0] === 'set' && o[1] === 'fillStyle').map((o) => o[2]);
      expect(fills.length).toBeGreaterThan(0);
      for (const f of fills) expect(flowers.has(f as string), String(f)).toBe(false);
    }
  });

  it('differs between the seasons', () => {
    setCanvasFactory(noCanvas);
    const fills = (s: SeasonKey) => {
      const { ctx, ops } = recordingCtx();
      paintGround(ctx, AREAS.yard, softLook(s));
      return ops.filter((o) => o[0] === 'set' && o[1] === 'fillStyle').map((o) => o[2]).join();
    };
    const all = new Set((['spring', 'summer', 'autumn', 'winter'] as const).map(fills));
    expect(all.size).toBe(4);
  });
});

describe('drawGround', () => {
  /** The screen rectangles of every blit and filled rectangle, from the recorded calls. */
  function rects(ops: unknown[][]): { x: number; y: number; w: number; h: number; img?: unknown }[] {
    return ops.flatMap((o) => {
      const n = o.slice(1) as number[];
      if (o[0] === 'fillRect') return [{ x: n[0]!, y: n[1]!, w: n[2]!, h: n[3]! }];
      if (o[0] !== 'drawImage') return [];
      const img = o[1] as { width: number; height: number };
      const a = o.slice(2) as number[];
      if (a.length >= 8) return [{ x: a[4]!, y: a[5]!, w: a[6]!, h: a[7]!, img }];
      if (a.length >= 4) return [{ x: a[0]!, y: a[1]!, w: a[2]!, h: a[3]!, img }];
      return [{ x: a[0]!, y: a[1]!, w: img.width, h: img.height, img }];
    });
  }
  const covered = (rs: ReturnType<typeof rects>, x: number, y: number): boolean => rs.some((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h);

  it('covers a 360×900 view over the 576 px Yard, the bands above and below it with the grass patch', () => {
    setCanvasFactory(recordingCanvas);
    const { ctx, ops } = recordingCtx();
    const view = { w: 360, h: 900 };
    drawGround(ctx, { x: 0, y: -100 }, view, 'summer', AREAS.yard);
    const all = rects(ops);
    const grass = all.filter((r) => r.img && (r.img as HTMLCanvasElement).width === GRASS_PATCH);
    for (let y = 0.5; y < view.h; y += 3) for (let x = 0.5; x < view.w; x += 3) expect(covered(all, x, y), `${x},${y}`).toBe(true);
    // Above the fence (screen y 0..92, the margin of the area's own picture below that) and below it (676 + 8 .. 900).
    for (const y of [0.5, 50, 91]) for (let x = 0.5; x < view.w; x += 3) expect(covered(grass, x, y), `${x},${y}`).toBe(true);
    for (const y of [685, 800, 899.5]) for (let x = 0.5; x < view.w; x += 3) expect(covered(grass, x, y), `${x},${y}`).toBe(true);
  });

  it('covers a view wider and taller than the area on every side', () => {
    setCanvasFactory(recordingCanvas);
    const { ctx, ops } = recordingCtx();
    const view = { w: 1200, h: 900 };
    drawGround(ctx, { x: -216, y: -162 }, view, 'winter', AREAS.meadow);
    const all = rects(ops);
    for (let y = 0.5; y < view.h; y += 5) for (let x = 0.5; x < view.w; x += 5) expect(covered(all, x, y), `${x},${y}`).toBe(true);
  });

  it('keeps one ground picture per area and season (seasons off is summer), and draws without a canvas', () => {
    setCanvasFactory(recordingCanvas);
    const pics = (season: SeasonKey | undefined, area: Area) => {
      const { ctx, ops } = recordingCtx();
      drawGround(ctx, { x: 0, y: 0 }, { w: 360, h: 576 }, season, area);
      return ops.filter((o) => o[0] === 'drawImage').map((o) => o[1]);
    };
    const summer = pics('summer', AREAS.yard);
    expect(pics(undefined, AREAS.yard)).toEqual(summer);
    expect(pics('winter', AREAS.yard)).not.toEqual(summer);
    expect(pics('summer', AREAS.meadow)).not.toEqual(summer);
    setCanvasFactory(() => undefined);
    const { ctx, ops } = recordingCtx();
    drawGround(ctx, { x: 0, y: -100 }, { w: 360, h: 900 }, 'autumn', AREAS.orchard);
    expect(ops.some((o) => o[0] === 'fill')).toBe(true);
  });
});
