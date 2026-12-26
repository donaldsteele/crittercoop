import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SeasonKey } from '../../data/seasons';
import { fillCtx } from '../../test/fillCtx';
import { recordingCtx } from '../../test/recordingCtx';
import { drawBackdrop } from '../../ui/components/Scene';
import { DECO_FLOOR, FESTIVAL_LOOKS, drawFestivalDeco } from '../festivalArt';
import { SEASON_LOOKS, drawSeasonSky } from '../scenery';
import { clearPictures, setCanvasFactory } from './softCache';
import { SPOT_SCENES } from '../postcard';
import { drawSoftBackdrop, hillHalf, paintSoftBackdrop, sceneTones, softBackdrop, softBackdropReady, type BackdropParts } from './softScene';

/** Where (how many ops into the recording `ops`) drawBackDecor was called with placements. */
const back = vi.hoisted(() => ({ ops: undefined as unknown[][] | undefined, at: [] as number[] }));
vi.mock('../decorArt', async (importActual) => {
  const actual = await importActual<typeof import('../decorArt')>();
  return {
    ...actual,
    drawBackDecor: (...a: Parameters<typeof actual.drawBackDecor>) => {
      if (a[1]?.length) back.at.push(back.ops?.length ?? -1);
      actual.drawBackDecor(...a);
    },
  };
});

// The side-on scenes in the soft style (soft art phase 3): the Coop's Scene (Scene's drawBackdrop, which the pet page,
// Hop and Snack Catch draw too) in every season and festival look. The spar arena's are in softArena.test.ts.

/** The Scene's canvas: 288 × 200, its ground line at 156, in 4 px blocks. */
const W = 288, H = 200, GROUND = 156, P = 4;
/** What Scene's drawBackdrop puts in its still picture at that size: the sun's box at the top right, and the Scene's tufts. */
const SCENE_PARTS: BackdropParts = {
  p: P, sun: [Math.ceil(W / P) - 9, 1], tufts: [[0.04, -1], [0.33, -1], [0.62, -1], [0.93, -1], [0.18, 2], [0.78, 3], [0.47, 4]],
};
const SEASONS: readonly (SeasonKey | undefined)[] = ['spring', 'summer', 'autumn', 'winter', undefined];
const FESTIVALS: readonly (string | undefined)[] = [...Object.keys(FESTIVAL_LOOKS), undefined];

function recordingCanvas(w: number, h: number): HTMLCanvasElement {
  const { ctx } = recordingCtx();
  return { width: w, height: h, getContext: () => ctx } as unknown as HTMLCanvasElement;
}
/** A recording context set up as a canvas is: drawing units scaled by the canvas density. */
function canvasCtx(density: number) {
  const rec = recordingCtx();
  rec.ctx.setTransform(density, 0, 0, density, 0, 0);
  rec.ops.length = 0;
  return rec;
}
type Blit = [string, HTMLCanvasElement, number, number, number, number];
const blits = (ops: unknown[][]): Blit[] => ops.filter((o) => o[0] === 'drawImage') as Blit[];

/** Everything a scene frame does, painted straight (no pictures can be made), as one string. */
function frame(draw: (g: CanvasRenderingContext2D) => void): string {
  setCanvasFactory(() => undefined);
  const rec = recordingCtx();
  draw(rec.ctx);
  return JSON.stringify(rec.ops);
}
const scene = (season: SeasonKey | undefined, festival: string | undefined, t: number, reduced: boolean) =>
  frame((g) => drawBackdrop(g, W, H, GROUND, P, t, reduced, festival, season));

/** True when every point of a grid over the canvas (every `step` px) is painted. */
function paintsAll(draw: (g: CanvasRenderingContext2D) => void, w: number, h: number, step = 8): boolean {
  setCanvasFactory(() => undefined);
  const f = fillCtx();
  draw(f.ctx);
  for (let y = 0.5; y < h; y += step) for (let x = 0.5; x < w; x += step) if (!f.paintedAt(x, y)) return false;
  return f.paintedAt(w - 0.5, h - 0.5);
}

beforeEach(() => clearPictures());
afterEach(() => {
  setCanvasFactory(undefined);
  clearPictures();
});

describe('the side-on scene in every season and festival look', () => {
  it('paints the whole canvas, in every season (and seasons off) with every festival look (and none)', () => {
    for (const season of SEASONS) {
      for (const festival of FESTIVALS) {
        expect(paintsAll((g) => drawBackdrop(g, W, H, GROUND, P, 1234, false, festival, season), W, H), `${season} ${festival}`).toBe(true);
      }
    }
  });

  it('any two seasons differ, with any festival look; seasons off is summer', () => {
    for (const festival of FESTIVALS) {
      const frames = (['spring', 'summer', 'autumn', 'winter'] as const).map((s) => scene(s, festival, 1234, false));
      expect(new Set(frames).size, String(festival)).toBe(4);
      expect(scene(undefined, festival, 1234, false), String(festival)).toBe(frames[1]);
    }
  });

  it('any two festival looks differ, in any season', () => {
    for (const season of SEASONS) {
      const frames = FESTIVALS.map((f) => scene(season, f, 1234, false));
      expect(new Set(frames).size, String(season)).toBe(FESTIVALS.length);
    }
  });

  it('nothing of the festival decoration or the season\'s drifting bits paints at or below groundY - DECO_FLOOR, or past the width', () => {
    for (const [w, ground, p] of [[W, GROUND, P], [120, 114, 3], [120, 80, 1], [144, 62, 2]] as const) {
      for (const t of [0, 777, 5000, 123456]) {
        for (const key of Object.keys(FESTIVAL_LOOKS)) {
          const rec = recordingCtx();
          drawFestivalDeco(rec.ctx, key, w, ground, p, t, false);
          const b = rec.bounds()!;
          expect(b, `${key} ${w}`).not.toBeNull();
          expect(b.y1, `${key} ${w} ${t}`).toBeLessThanOrEqual(ground - DECO_FLOOR);
          expect(b.x0, `${key} ${w} ${t}`).toBeGreaterThanOrEqual(0);
          expect(b.x1, `${key} ${w} ${t}`).toBeLessThanOrEqual(w);
          expect(b.y0, `${key} ${w} ${t}`).toBeGreaterThanOrEqual(0);
        }
        for (const season of ['spring', 'autumn', 'winter'] as const) {
          for (const pictures of [false, true]) {
            setCanvasFactory(pictures ? recordingCanvas : () => undefined);
            const rec = canvasCtx(2);
            drawSeasonSky(rec.ctx, season, w, ground, p, t, false);
            const b = rec.bounds()!;
            expect(b, `${season} ${w}`).not.toBeNull();
            expect(b.y1 / 2, `${season} ${w} ${t}`).toBeLessThanOrEqual(ground - DECO_FLOOR);
            expect(b.x0, `${season} ${w} ${t}`).toBeGreaterThanOrEqual(0);
            expect(b.x1 / 2, `${season} ${w} ${t}`).toBeLessThanOrEqual(w);
            expect(b.y0, `${season} ${w} ${t}`).toBeGreaterThanOrEqual(0);
          }
        }
      }
    }
  });

  it('with reduced motion two frames are the same, in every season and festival look; without it, the scene moves', () => {
    for (const season of SEASONS) {
      for (const festival of FESTIVALS) {
        const still = scene(season, festival, 0, true);
        expect(scene(season, festival, 5000, true), `${season} ${festival}`).toBe(still);
        expect(scene(season, festival, 123456, true), `${season} ${festival}`).toBe(still);
        expect(scene(season, festival, 5000, false), `${season} ${festival}`).not.toBe(scene(season, festival, 0, false));
      }
    }
  });

  it('the still part is one picture, painted once across 10 frames, and blitted unscaled on a device pixel', () => {
    for (const density of [1, 2, 3]) {
      clearPictures();
      const made: [number, number][] = [];
      setCanvasFactory((w, h) => (made.push([w, h]), recordingCanvas(w, h)));
      let first = 0;
      for (let i = 0; i < 10; i++) {
        const rec = canvasCtx(density);
        drawBackdrop(rec.ctx, W, H, GROUND, P, i * 137, false, 'starry-night', 'winter');
        if (i === 0) first = made.length;
        const [, pic, x, y, w, h] = blits(rec.ops)[0]!;
        expect([x, y]).toEqual([0, 0]);
        expect([w * density, h * density]).toEqual([pic.width, pic.height]);
      }
      expect(made.filter(([w, h]) => w === W * density && h === H * density), `density ${density}`).toHaveLength(1);
      // the frames after the first make no picture at all: the clouds and drifting flakes are kept pictures too
      expect(made.length, `density ${density}`).toBe(first);
    }
  });

  it('softBackdrop is the picture the scene blits: one per size, season and density', () => {
    setCanvasFactory(recordingCanvas);
    // drawBackdrop blits the very canvas softBackdrop makes for its parts
    const scene = softBackdrop(W, H, GROUND, SEASON_LOOKS.summer, 2, SCENE_PARTS)!;
    const rec = canvasCtx(2);
    drawBackdrop(rec.ctx, W, H, GROUND, P, 0, true);
    expect(blits(rec.ops)[0]![1]).toBe(scene);
    const summer = softBackdrop(W, H, GROUND, SEASON_LOOKS.summer, 2, { p: P })!;
    expect([summer.width, summer.height]).toEqual([2 * W, 2 * H]);
    expect(softBackdrop(W, H, GROUND, SEASON_LOOKS.summer, 2, { p: P })).toBe(summer);
    expect(softBackdrop(W, H, GROUND, SEASON_LOOKS.winter, 2, { p: P })).not.toBe(summer);
    expect(softBackdrop(W, H, GROUND, SEASON_LOOKS.summer, 3, { p: P })).not.toBe(summer);
    expect(softBackdrop(120, 128, 114, SEASON_LOOKS.summer, 2, { p: 3 })).not.toBe(summer);
  });

  it('stands the hilltop decor between the far ridge and the near one, so the near ridge hides its foot; ground pieces are not its to draw', () => {
    setCanvasFactory(() => undefined);
    const t = sceneTones(SEASON_LOOKS.summer);
    const stop = (ops: unknown[][], colour: string): number => ops.findIndex((o) => o[0] === 'addColorStop' && o[2] === colour);
    for (const placements of [[{ slot: 0, decorId: 6 }], [{ slot: 1, decorId: 6 }, { slot: 3, decorId: 2 }]]) {
      const rec = recordingCtx();
      back.ops = rec.ops;
      back.at.length = 0;
      paintSoftBackdrop(rec.ctx, W, H, GROUND, SEASON_LOOKS.summer, { p: P, back: placements });
      expect(back.at).toHaveLength(1);
      expect(stop(rec.ops, t.far[0])).toBeGreaterThanOrEqual(0);
      expect(stop(rec.ops, t.far[0])).toBeLessThan(back.at[0]!);
      expect(stop(rec.ops, t.hill[0])).toBeGreaterThan(back.at[0]!);
    }
    // no hilltop piece: drawBackDecor is not called, and the picture is the plain one
    back.at.length = 0;
    paintSoftBackdrop(recordingCtx().ctx, W, H, GROUND, SEASON_LOOKS.summer, { p: P, back: [{ slot: 3, decorId: 2 }] });
    expect(back.at).toEqual([]);
    back.ops = undefined;
    const plain = frame((g) => paintSoftBackdrop(g, W, H, GROUND, SEASON_LOOKS.summer, { p: P }));
    expect(frame((g) => paintSoftBackdrop(g, W, H, GROUND, SEASON_LOOKS.summer, { p: P, back: [] }))).toBe(plain);
    expect(frame((g) => paintSoftBackdrop(g, W, H, GROUND, SEASON_LOOKS.summer, { p: P, back: [{ slot: 0, decorId: 6 }] }))).not.toBe(plain);
  });

  it('a trip spot\'s colours make a scene of their own; only the Crystal Caves are dark', () => {
    const frames = Object.values(SPOT_SCENES).map((s) => frame((g) => paintSoftBackdrop(g, W, H, GROUND, s, { p: P })));
    expect(new Set(frames).size).toBe(Object.keys(SPOT_SCENES).length);
    expect(Object.entries(SPOT_SCENES).filter(([, s]) => sceneTones(s).dark).map(([id]) => id)).toEqual(['2']);
    for (const s of Object.values(SEASON_LOOKS)) expect(sceneTones(s).dark).toBe(false);
  });

  it('never paints in black', () => {
    for (const season of SEASONS) {
      const ops = JSON.parse(scene(season, 'starry-night', 777, false)) as unknown[][];
      for (const o of ops) {
        const c = o[0] === 'addColorStop' ? o[2] : o[0] === 'set' && (o[1] === 'fillStyle' || o[1] === 'strokeStyle') ? o[2] : undefined;
        if (typeof c === 'string') expect(c, String(season)).not.toMatch(/^#0{6}$|^rgba\(0, ?0, ?0,|^black$/i);
      }
    }
  });
});

describe('the backdrop painted in slices (softBackdropReady)', () => {
  /** Pictures on recording canvases (their ops kept by canvas), and the 1 × 1 canvas finishPaint draws on, its blits kept. */
  function slicedCanvases() {
    const ops = new Map<HTMLCanvasElement, unknown[][]>();
    const finished: unknown[] = [];
    setCanvasFactory((w, h) => {
      if (w === 1 && h === 1) return { width: 1, height: 1, getContext: () => ({ drawImage: (c: unknown) => finished.push(c) }) } as unknown as HTMLCanvasElement;
      const rec = recordingCtx();
      const c = { width: w, height: h, getContext: () => rec.ctx } as unknown as HTMLCanvasElement;
      (rec.ctx as { canvas: HTMLCanvasElement }).canvas = c;
      rec.ops.length = 0; // (not the canvas set just now)
      ops.set(c, rec.ops);
      return c;
    });
    return { ops, finished };
  }
  /** The calls softBackdropReady takes (ms 0: one slice each) until it says ready; the last one finds the picture kept. */
  const callsUntilReady = (g: CanvasRenderingContext2D, ms = 0): number => {
    let n = 1;
    while (!softBackdropReady(g, W, H, GROUND, SEASON_LOOKS.winter, SCENE_PARTS, ms)) if (++n > 50) throw new Error('never ready');
    return n;
  };

  it('paints the picture a slice a call, each finished on the spot, says ready only once it is kept, and the scene then blits it', () => {
    const { ops, finished } = slicedCanvases();
    const rec = canvasCtx(3);
    expect(callsUntilReady(rec.ctx)).toBe(6); // five slices (sky, hills, grass, blades, what lies on the meadow), then ready
    const [pic, ...others] = [...ops.keys()];
    expect(others).toEqual([]);
    expect([pic!.width, pic!.height]).toEqual([3 * W, 3 * H]);
    expect(finished).toEqual([pic, pic, pic, pic, pic]);
    // drawn now, it is one blit of that picture, and no backdrop is painted again
    const frame = canvasCtx(3);
    drawBackdrop(frame.ctx, W, H, GROUND, P, 0, true, undefined, 'winter');
    expect(blits(frame.ops)[0]![1]).toBe(pic);
    expect([...ops.keys()].filter((c) => c.width === 3 * W)).toEqual([pic]);
  });

  it('the picture painted in slices is the one painted whole: the same paint, in the same order', () => {
    const { ops } = slicedCanvases();
    callsUntilReady(canvasCtx(2).ctx);
    const sliced = [...ops.values()][0]!;
    clearPictures();
    const whole = softBackdrop(W, H, GROUND, SEASON_LOOKS.winter, 2, SCENE_PARTS)!;
    // (each slice is wrapped in save, scale and restore of its own; the cache asks after a lost context between them)
    const paint = (o: unknown[][]): string => JSON.stringify(o.filter((op) => !['save', 'restore', 'scale', 'isContextLost'].includes(op[0] as string)));
    expect(paint(sliced).length).toBeGreaterThan(1000);
    expect(paint(sliced)).toBe(paint(ops.get(whole)!));
  });

  it('with time to spare, paints every slice in one call (and draws in the next); with no picture to be had, is ready at once', () => {
    slicedCanvases();
    expect(callsUntilReady(canvasCtx(2).ctx, Infinity)).toBe(2);
    setCanvasFactory(() => undefined);
    expect(callsUntilReady(canvasCtx(2).ctx)).toBe(1);
  });

  it('a backdrop drawn straight (drawSoftBackdrop) meanwhile does not paint it twice', () => {
    const { ops } = slicedCanvases();
    const rec = canvasCtx(2);
    expect(softBackdropReady(rec.ctx, W, H, GROUND, SEASON_LOOKS.winter, SCENE_PARTS, 0)).toBe(false);
    drawSoftBackdrop(rec.ctx, W, H, GROUND, SEASON_LOOKS.winter, SCENE_PARTS);
    expect(softBackdropReady(rec.ctx, W, H, GROUND, SEASON_LOOKS.winter, SCENE_PARTS, 0)).toBe(true);
    // the half-painted canvas was given back
    expect([...ops.keys()].map((c) => c.width)).toEqual([0, 2 * W]);
  });
});

describe('the hills\' height', () => {
  it('in 2 px blocks and up, a half block, as the old ridge; in 1 px blocks (Hop, Snack Catch), as tall for the sky as the Coop\'s', () => {
    expect(hillHalf(4, 156)).toBe(2);
    expect(hillHalf(3, 114)).toBe(1.5);
    expect(hillHalf(2, 62)).toBe(1);
    expect(hillHalf(12, 480)).toBe(6);
    expect(hillHalf(1, 78)).toBe(1);
    expect(hillHalf(1, 117)).toBe(1.5);
    expect(hillHalf(1, 20)).toBe(0.5); // never lower than the old ridge
    // the hills painted: at p = 1 they rise 1.5 times as high as at p = 2 over the same ground line (the old ridge: half)
    const rise = (p: number, ground: number): number => {
      const rec = recordingCtx();
      paintSoftBackdrop(rec.ctx, 120, 140, ground, SEASON_LOOKS.summer, { p });
      return ground - Math.min(...rec.ops.filter((o) => o[0] === 'lineTo' && (o[2] as number) < ground).map((o) => o[2] as number));
    };
    expect(rise(2, 117)).toBeGreaterThan(8);
    expect(rise(1, 117) / rise(2, 117)).toBeCloseTo(1.5, 1);
  });
});
