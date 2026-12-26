import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SeasonKey } from '../../data/seasons';
import { recordingCtx } from '../../test/recordingCtx';
import { AREAS, type Area } from '../../world/area';
import { TILE } from '../../world/grid';
import type { WorldThing } from '../../world/yard';
import { drawWorldFrame, thingSprites, type ThingState, type WorldSprite } from '../worldScene';
import { ambientSprites, drawGroundMotion, type AmbientKind } from './softAmbient';
import { clearPictures, pictureCount, setCanvasFactory } from './softCache';
import { drawSoftThing, type SoftThing } from './softThings';

const AREA_LIST: readonly Area[] = [AREAS.yard, AREAS.meadow, AREAS.orchard];
const SEASONS: readonly (SeasonKey | undefined)[] = [undefined, 'spring', 'summer', 'autumn', 'winter'];
const CAM = { x: 0, y: 0 };
const VIEW = { w: 360, h: 740 };

/** A canvas stand-in whose 2D context records (and draws nothing), so pictures can be made in jsdom. */
function recordingCanvas(w: number, h: number): HTMLCanvasElement {
  const { ctx } = recordingCtx();
  return { width: w, height: h, getContext: () => ctx } as unknown as HTMLCanvasElement;
}

/** The calls as data: gradient stubs and canvases carry functions, which JSON leaves out. */
const asData = (ops: unknown[][]): string => JSON.stringify(ops);

const kinds = (area: Area, tMs: number, season: SeasonKey | undefined): Set<AmbientKind> =>
  new Set(ambientSprites(area, CAM, tMs, season, true).map((s) => s.kind));

/** Everything moving draws at tMs: the ground's motion, then each drifting sprite. */
function motionOps(area: Area, tMs: number, season: SeasonKey | undefined): unknown[][] {
  const { ctx, ops } = recordingCtx();
  drawGroundMotion(ctx, area, CAM, tMs, season, true);
  for (const s of ambientSprites(area, CAM, tMs, season, true)) s.draw(ctx);
  return ops;
}

beforeEach(() => clearPictures());
afterEach(() => {
  setCanvasFactory(undefined);
  clearPictures();
});

describe('ambient motion', () => {
  it('is off when not moving: no sprites, and the ground motion records nothing', () => {
    setCanvasFactory(recordingCanvas);
    for (const area of AREA_LIST) for (const season of SEASONS) {
      expect(ambientSprites(area, CAM, 5000, season, false)).toEqual([]);
      const { ctx, ops } = recordingCtx();
      drawGroundMotion(ctx, area, CAM, 5000, season, false);
      expect(ops).toEqual([]);
    }
    expect(pictureCount()).toBe(0);
  });

  it('has butterflies in spring and summer, petals in spring, leaves in autumn, snow in winter', () => {
    for (const area of AREA_LIST) {
      for (const season of ['spring', 'summer', undefined] as const) {
        expect(kinds(area, 5000, season).has('butterfly'), `${area.key} ${season}`).toBe(true);
        expect(kinds(area, 5000, season).has('snow'), `${area.key} ${season}`).toBe(false);
      }
      expect(kinds(area, 5000, 'spring').has('petal')).toBe(true);
      expect(kinds(area, 5000, 'summer').has('petal')).toBe(false);
      expect(kinds(area, 5000, 'autumn').has('leaf')).toBe(true);
      expect(kinds(area, 5000, 'autumn').has('butterfly')).toBe(false);
      expect(kinds(area, 5000, 'winter').has('snow')).toBe(true);
      expect(kinds(area, 5000, 'winter').has('butterfly')).toBe(false);
      expect(kinds(area, 5000, 'winter').has('leaf')).toBe(false);
    }
  });

  it('has smoke where the area has a chimney or a cooking pot: the Yard, not the Orchard or the Meadow', () => {
    for (const season of SEASONS) {
      expect(kinds(AREAS.yard, 5000, season).has('smoke')).toBe(true);
      expect(kinds(AREAS.orchard, 5000, season).has('smoke')).toBe(false);
      expect(kinds(AREAS.meadow, 5000, season).has('smoke')).toBe(false);
    }
  });

  it('is a pure function of tMs: the same time draws the same, and half a second later things have moved', () => {
    setCanvasFactory(recordingCanvas);
    for (const area of AREA_LIST) for (const season of SEASONS) {
      expect(asData(motionOps(area, 12_345, season)), `${area.key} ${season}`).toBe(asData(motionOps(area, 12_345, season)));
      expect(asData(motionOps(area, 0, season)), `${area.key} ${season}`).not.toBe(asData(motionOps(area, 500, season)));
    }
  });

  it('keeps every drifting sprite inside the area grown by 32 px, over a minute', () => {
    for (const area of AREA_LIST) for (const season of SEASONS) {
      for (let t = 0; t <= 60_000; t += 1000) {
        for (const s of ambientSprites(area, CAM, t, season, true)) {
          const { ctx, bounds } = recordingCtx();
          s.draw(ctx);
          const b = bounds();
          if (!b) continue;
          const at = `${area.key} ${season} ${t} ${s.kind}`;
          expect(b.x0, at).toBeGreaterThanOrEqual(-32);
          expect(b.y0, at).toBeGreaterThanOrEqual(-32);
          expect(b.x1, at).toBeLessThanOrEqual(area.px.w + 32);
          expect(b.y1, at).toBeLessThanOrEqual(area.px.h + 32);
        }
      }
    }
  });

  it('draws the ground motion on top only: over the ponds and the tufts, within the area', () => {
    setCanvasFactory(recordingCanvas);
    for (const area of AREA_LIST) for (const season of SEASONS) for (const t of [0, 2500, 7000]) {
      const { ctx, ops, bounds } = recordingCtx();
      drawGroundMotion(ctx, area, CAM, t, season, true);
      // the ground is never painted again: no gradient, no picture but the cached ground's
      expect(ops.some((o) => o[0] === 'createLinearGradient' || o[0] === 'createRadialGradient')).toBe(false);
      const b = bounds();
      if (!b) continue;
      expect(b.x0).toBeGreaterThanOrEqual(0);
      expect(b.y0).toBeGreaterThanOrEqual(0);
      expect(b.x1).toBeLessThanOrEqual(area.px.w);
      expect(b.y1).toBeLessThanOrEqual(area.px.h);
    }
  });

  it('never caches a picture per moment: after the first frame, 200 more frames add no picture', () => {
    setCanvasFactory(recordingCanvas);
    for (const area of AREA_LIST) for (const season of SEASONS) {
      clearPictures();
      const frame = (t: number): void => {
        const { ctx } = recordingCtx();
        drawGroundMotion(ctx, area, CAM, t, season, true);
        for (const s of [...thingSprites(area.things, CAM, [], t, { ...FULL, season }, true), ...ambientSprites(area, CAM, t, season, true)]) s.draw(ctx);
      };
      frame(0);
      const first = pictureCount();
      expect(first).toBeGreaterThan(0);
      for (let i = 1; i <= 200; i++) frame(i * 137);
      expect(pictureCount(), `${area.key} ${season}`).toBe(first);
    }
  });
});

/** Every bed empty and every bush and tree full, in summer unless a test says otherwise. */
const FULL: ThingState = { bed: () => 'empty', bushReady: () => true, treeReady: () => true };

/** What a thing drew as before ambient motion: its soft picture, feet-centre on its footprint's bottom centre. */
function artOf(t: WorldThing): SoftThing | undefined {
  if (t.kind === 'pond') return undefined;
  if (t.kind === 'bed') return 'bed-empty';
  return t.kind;
}

describe('crown sway', () => {
  it('thingSprites with moving false draws exactly as before: each thing its picture at its feet, nothing sheared', () => {
    setCanvasFactory(recordingCanvas);
    for (const area of AREA_LIST) for (const season of SEASONS) {
      const cam = { x: 40, y: -82 };
      const state = { ...FULL, season };
      const expected = recordingCtx();
      for (const t of area.things) {
        const art = artOf(t);
        if (art) drawSoftThing(expected.ctx, art, (t.tx + t.w / 2) * TILE - cam.x, (t.ty + t.h) * TILE - cam.y, season);
      }
      for (const moving of [undefined, false] as const) {
        for (const tMs of [0, 4321]) {
          const got = recordingCtx();
          const sprites = moving === undefined ? thingSprites(area.things, cam, [], tMs, state) : thingSprites(area.things, cam, [], tMs, state, moving);
          for (const s of sprites) s.draw(got.ctx);
          expect(asData(got.ops), `${area.key} ${season} ${moving} ${tMs}`).toBe(asData(expected.ops));
        }
      }
    }
  });

  it('with moving, a tree or bush crown leans by a small shear about its feet line, smoothed; the house does not', () => {
    setCanvasFactory(recordingCanvas);
    const yard = AREAS.yard;
    const leans: number[] = [];
    for (let tMs = 0; tMs < 20_000; tMs += 250) {
      for (const [i, s] of thingSprites(yard.things, CAM, [], tMs, FULL, true).entries()) {
        const thing = yard.things[i]!;
        const { ctx, ops } = recordingCtx();
        s.draw(ctx);
        const shear = ops.find((o) => o[0] === 'transform');
        if (thing.kind !== 'tree' && thing.kind !== 'bush') {
          expect(shear, thing.id).toBeUndefined();
          continue;
        }
        if (!shear) continue;
        const [, a, b, c, d, e, f] = shear as number[];
        expect([a, b, d, f]).toEqual([1, 0, 1, 0]);
        // x' = x - c (y - feet): the feet line stays put
        expect(e! / -c!).toBeCloseTo(s.feet - CAM.y, 6);
        const lean = Math.abs(c!) * (thing.kind === 'tree' ? 84 : 33);
        leans.push(lean);
        expect(lean, thing.id).toBeLessThanOrEqual(2);
        expect(ops).toContainEqual(['set', 'imageSmoothingEnabled', true]);
      }
    }
    expect(Math.max(...leans)).toBeGreaterThan(0.5);
  });
});

describe('reduced motion', () => {
  it('a still frame is the same at any two times', () => {
    setCanvasFactory(recordingCanvas);
    for (const area of AREA_LIST) for (const season of SEASONS) {
      const frame = (tMs: number): string => {
        const { ctx, ops } = recordingCtx();
        const sprites: WorldSprite[] = [...thingSprites(area.things, CAM, [], tMs, { ...FULL, season }, false), ...ambientSprites(area, CAM, tMs, season, false)];
        drawWorldFrame(ctx, CAM, VIEW, season, sprites, area, tMs, false);
        return asData(ops);
      };
      expect(frame(1000), `${area.key} ${season}`).toBe(frame(9000));
    }
  });
});

describe('ground motion leaves the context as it found it', () => {
  it("restores strokeStyle and lineWidth after the ponds' ripples, on open water and on ice", () => {
    setCanvasFactory(recordingCanvas);
    for (const season of [undefined, 'summer', 'winter'] as const) {
      for (let t = 0; t < 7000; t += 500) {
        const { ctx, ops } = recordingCtx();
        ctx.strokeStyle = '#123456';
        ctx.lineWidth = 3;
        drawGroundMotion(ctx, AREAS.yard, CAM, t, season, true);
        expect([ctx.strokeStyle, ctx.lineWidth], `${season} at ${t}`).toEqual(['#123456', 3]);
        // a ripple really was drawn in some of these (the stroke is the evidence)
        if (season === 'summer' && t === 0) expect(ops.some((o) => o[0] === 'stroke')).toBe(true);
      }
    }
  });
});

describe('snowflakes at a density whose backing is not a whole 8 px', () => {
  afterEach(() => {
    delete (window as { devicePixelRatio?: number }).devicePixelRatio;
  });

  it('are blitted at their picture size over the density (as drawPicture does), not squeezed to 8 x 8', () => {
    Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: 1.3 }); // ceil(8 x 1.3) = 11 backing px
    setCanvasFactory(recordingCanvas);
    const { ctx, ops } = recordingCtx();
    for (const s of ambientSprites(AREAS.meadow, CAM, 5000, 'winter', true)) if (s.kind === 'snow') s.draw(ctx);
    const blits = ops.filter((o) => o[0] === 'drawImage');
    expect(blits.length).toBeGreaterThan(0);
    for (const b of blits) expect([b[4], b[5]]).toEqual([11 / 1.3, 11 / 1.3]);
  });
});
