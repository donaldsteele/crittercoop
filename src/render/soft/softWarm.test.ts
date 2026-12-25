import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { recordingCtx } from '../../test/recordingCtx';
import { AREAS } from '../../world/area';
import { clearPictures, picture, pictureBytes, pictureCount, setCanvasFactory, SOFT_CACHE_BYTES } from './softCache';
import { lightReady } from './softLight';
import { GRASS_PATCH, groundBytes, groundPicture, groundReady } from './softGround';
import { softThingBytes, softThingReady, type SoftThing } from './softThings';
import { nextWarmStep, thingArts, warmFrame, warmSteps } from './softWarm';

function recordingCanvas(w: number, h: number): HTMLCanvasElement {
  const { ctx } = recordingCtx();
  return { width: w, height: h, getContext: () => ctx } as unknown as HTMLCanvasElement;
}

beforeEach(() => clearPictures());
afterEach(() => {
  vi.restoreAllMocks();
  setCanvasFactory(undefined);
  clearPictures();
});

describe('thingArts', () => {
  it('lists every picture a thing can show, whatever its state', () => {
    expect(thingArts('bed')).toEqual(['bed-empty', 'bed-dry', 'bed-growing', 'bed-ripe']);
    expect(thingArts('bush')).toEqual(['bush', 'bush-bare']);
    expect(thingArts('fruit-tree')).toEqual(['fruit-tree', 'fruit-tree-bare']);
    expect(thingArts('pond')).toEqual([]);
    for (const kind of ['house', 'tree', 'nest', 'board', 'pot', 'toybox', 'stall'] as const) expect(thingArts(kind)).toEqual([kind]);
  });
});

describe('warmSteps', () => {
  const MEADOW: readonly SoftThing[] = ['bush', 'bush-bare', 'tree', 'stall'];

  it("paints the area's ground and every thing it can show, one short step at a time, and says when each is done", () => {
    setCanvasFactory(recordingCanvas);
    const steps = warmSteps(AREAS.meadow, 'winter', 2);
    expect(steps.map((s) => s.what).sort()).toEqual(['ground', ...MEADOW].sort());
    expect(steps[0]!.what).toBe('ground');
    expect(steps[0]!.bytes).toBe(groundBytes(AREAS.meadow, 2) + (GRASS_PATCH * 2) ** 2 * 4);
    for (const s of steps.slice(1)) expect(s.bytes, s.what).toBe(softThingBytes(s.what as SoftThing, 2));
    let runs = 0;
    for (const s of steps) {
      while (!s.done()) {
        s.run();
        runs++;
      }
    }
    expect(runs).toBeGreaterThan(12); // the ground alone is a dozen slices
    expect(groundReady(AREAS.meadow, 'winter', 2)).toBe(true);
    for (const art of MEADOW) expect(softThingReady(art, 'winter', 2), art).toBe(true);
    expect(softThingReady('stall', 'summer', 2)).toBe(false);
    expect(pictureBytes()).toBe(steps.reduce((n, s) => n + s.bytes, 0));
    expect(groundPicture(AREAS.meadow, 'winter')).toBeDefined();
  });

  it("covers each area's things: the Orchard's fruit trees, the Yard's beds and bushes in every state and its decor spots", () => {
    const arts = (key: 'yard' | 'meadow' | 'orchard'): string[] => warmSteps(AREAS[key], 'summer', 1).slice(1).map((s) => s.what).sort();
    expect(arts('meadow')).toEqual([...MEADOW].sort());
    expect(arts('orchard')).toEqual(['fruit-tree', 'fruit-tree-bare', 'tree']);
    expect(arts('yard')).toEqual([
      'bed-dry', 'bed-empty', 'bed-growing', 'bed-ripe', 'board', 'bush', 'bush-bare', 'decor-spot', 'house', 'nest', 'pot', 'toybox', 'tree',
    ]);
  });

  it('has nothing to wait for when no picture can be made, once the area is worked out', () => {
    setCanvasFactory(() => undefined);
    for (const s of warmSteps(AREAS.orchard, 'spring', 2)) {
      let runs = 0;
      while (!s.done() && runs < 30) {
        s.run();
        runs++;
      }
      expect(s.done(), s.what).toBe(true);
      expect(runs, s.what).toBeLessThanOrEqual(s.what === 'ground' ? 20 : 1); // the ground: its geometry's pieces, then one try
    }
    expect(pictureCount()).toBe(0);
  });
});

describe('nextWarmStep', () => {
  it('gives the steps of the areas in order until all are done, then none', () => {
    setCanvasFactory(recordingCanvas);
    const areas = [AREAS.orchard, AREAS.meadow];
    const seen: string[] = [];
    for (let i = 0; i < 200; i++) {
      const s = nextWarmStep(areas, 'autumn', 1);
      if (!s) break;
      if (seen.at(-1) !== s.what) seen.push(s.what);
      s.run();
    }
    expect(nextWarmStep(areas, 'autumn', 1)).toBeUndefined();
    expect(seen[0]).toBe('ground');
    expect(seen).toEqual(['ground', 'fruit-tree', 'fruit-tree-bare', 'tree', 'ground', 'stall', 'bush', 'bush-bare']);
    expect(groundReady(AREAS.meadow, 'autumn', 1)).toBe(true);
    expect(groundReady(AREAS.yard, 'autumn', 1)).toBe(false);
  });

  it('skips a picture that would take the cache past its byte budget', () => {
    setCanvasFactory(recordingCanvas);
    const ground = warmSteps(AREAS.meadow, 'summer', 2)[0]!.bytes;
    const side = Math.floor(Math.sqrt((SOFT_CACHE_BYTES - ground / 2) / 4));
    picture('big', side, side, () => undefined, 1);
    const s = nextWarmStep([AREAS.meadow], 'summer', 2)!;
    expect(s.what).not.toBe('ground');
    s.run();
    expect(pictureBytes()).toBeLessThanOrEqual(SOFT_CACHE_BYTES);
  });
});

describe('warmFrame', () => {
  const VIEW = { w: 360, h: 740 };

  it("paints the area's ground, its things and the light a little at a time, and is ready once all are kept", () => {
    setCanvasFactory(recordingCanvas);
    let t = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (t += 2));
    let frames = 1;
    while (!warmFrame(AREAS.orchard, 'winter', VIEW, 8, 2)) frames++;
    expect(frames).toBeGreaterThan(3);
    // the frame that painted the last picture still holds: the one after draws, with nothing left to paint
    expect(groundReady(AREAS.orchard, 'winter', 2)).toBe(true);
    for (const art of ['fruit-tree', 'fruit-tree-bare', 'tree'] as const) expect(softThingReady(art, 'winter', 2), art).toBe(true);
    expect(lightReady(VIEW, 'winter', 2)).toBe(true);
    const count = pictureCount();
    expect(warmFrame(AREAS.orchard, 'winter', VIEW, 8, 2)).toBe(true);
    expect(pictureCount()).toBe(count);
  });

  it('is not ready again once one of its pictures is dropped, until that one is painted again', () => {
    setCanvasFactory(recordingCanvas);
    while (!warmFrame(AREAS.meadow, 'summer', VIEW, 8, 1));
    clearPictures('thing:stall');
    expect(softThingReady('stall', 'summer', 1)).toBe(false);
    while (!warmFrame(AREAS.meadow, 'summer', VIEW, 8, 1));
    expect(softThingReady('stall', 'summer', 1)).toBe(true);
    // another view: its light
    expect(lightReady({ w: 400, h: 800 }, 'summer', 1)).toBe(false);
    while (!warmFrame(AREAS.meadow, 'summer', { w: 400, h: 800 }, 8, 1));
    expect(lightReady({ w: 400, h: 800 }, 'summer', 1)).toBe(true);
  });

  it('holds only while the area is worked out when no picture can be made', () => {
    setCanvasFactory(() => undefined);
    let frames = 1;
    while (!warmFrame(AREAS.yard, 'spring', VIEW, 8, 2) && frames < 30) frames++;
    expect(frames).toBeLessThan(30);
    expect(pictureCount()).toBe(0);
  });
});
