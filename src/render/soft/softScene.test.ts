import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SeasonKey } from '../../data/seasons';
import { fillCtx } from '../../test/fillCtx';
import { recordingCtx } from '../../test/recordingCtx';
import { drawBackdrop } from '../../ui/components/Scene';
import { DECO_FLOOR, FESTIVAL_LOOKS, drawFestivalDeco } from '../festivalArt';
import { SEASON_LOOKS, drawSeasonSky } from '../scenery';
import { ARENA_PROPS, drawArena, type ArenaProp } from '../sparArt';
import { clearPictures, setCanvasFactory } from './softCache';
import { SPOT_SCENES } from '../postcard';
import { paintArenaProp, paintSoftBackdrop, sceneTones, softBackdrop } from './softScene';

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
// Hop and Snack Catch draw too) in every season and festival look, and the spar arena with every event prop.

/** The Scene's canvas: 288 × 200, its ground line at 156, in 4 px blocks. */
const W = 288, H = 200, GROUND = 156, P = 4;
const SEASONS: readonly (SeasonKey | undefined)[] = ['spring', 'summer', 'autumn', 'winter', undefined];
const FESTIVALS: readonly (string | undefined)[] = [...Object.keys(FESTIVAL_LOOKS), undefined];
const PROPS: readonly (ArenaProp | null)[] = [...ARENA_PROPS, null];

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
const arena = (prop: ArenaProp | null, t: number, reduced: boolean) => frame((g) => drawArena(g, 144, 84, prop, t, reduced));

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

describe('the spar arena', () => {
  /** The arena's 144 × 84 canvas: 2 px blocks, 72 columns, the ground line at block 31. */
  it('paints the whole canvas with every prop and none', () => {
    for (const prop of PROPS) expect(paintsAll((g) => drawArena(g, 144, 84, prop, 1234, false), 144, 84, 4), String(prop)).toBe(true);
  });

  it('any two props differ, and none differs from them all', () => {
    expect(new Set(PROPS.map((p) => arena(p, 1234, false))).size).toBe(PROPS.length);
    const shapes = ARENA_PROPS.map((p) => frame((g) => paintArenaProp(g, p, 100)));
    expect(new Set(shapes).size).toBe(ARENA_PROPS.length);
  });

  it('holds still with reduced motion, with every prop and none', () => {
    for (const prop of PROPS) {
      expect(arena(prop, 5000, true), String(prop)).toBe(arena(prop, 0, true));
      expect(arena(prop, 123456, true), String(prop)).toBe(arena(prop, 0, true));
    }
  });

  /** Where the prop's picture lands at `t` (its blit's top-left and side), at density 2. */
  function propAt(prop: ArenaProp, t: number, reduced = false): [number, number, number] {
    setCanvasFactory(recordingCanvas);
    const rec = canvasCtx(2);
    drawArena(rec.ctx, 144, 84, prop, t, reduced);
    const b = blits(rec.ops).at(-1)!;
    return [b[2], b[3], b[4]];
  }

  it('each prop keeps its old place and its 16-block box, and moves as it did: bob, shake, scuttle, drift', () => {
    // [x, y] in 2 px blocks at t = 0: the old places
    const at0: Record<ArenaProp, [number, number]> = {
      thunder: [28, 1], 'the-dark': [6, 1], water: [28, 19], 'loud-noises': [51, 2], bugs: [27, 20], ghosts: [28, 3],
    };
    for (const prop of ARENA_PROPS) {
      const [x, y, side] = propAt(prop, 0);
      expect([x, y, side], prop).toEqual([at0[prop][0] * 2, at0[prop][1] * 2, 32]);
    }
    // bob: a block down on every other 400 ms beat; shake: a block right
    for (const prop of ['thunder', 'water'] as const) expect(propAt(prop, 400)[1] - propAt(prop, 0)[1], prop).toBe(2);
    expect(propAt('loud-noises', 400)[0] - propAt('loud-noises', 0)[0]).toBe(2);
    expect(propAt('loud-noises', 800)[0] - propAt('loud-noises', 0)[0]).toBe(0);
    // scuttle: 0, 1, 2, 3, 3, 2, 1, 0 blocks along, every 250 ms
    expect([0, 1, 2, 3, 4, 5, 6, 7].map((i) => (propAt('bugs', i * 250)[0] - propAt('bugs', 0)[0]) / 2)).toEqual([0, 1, 2, 3, 3, 2, 1, 0]);
    // drift: 0, 1, 1, 0 blocks down, every 600 ms
    expect([0, 1, 2, 3].map((i) => (propAt('ghosts', i * 600)[1] - propAt('ghosts', 0)[1]) / 2)).toEqual([0, 1, 1, 0]);
    // the dark holds its place; the lights flicker instead
    expect(propAt('the-dark', 400)).toEqual(propAt('the-dark', 0));
    expect(arena('the-dark', 100, false)).not.toBe(arena('the-dark', 300, false));
  });

  it('the dark veils the arena; no other prop does', () => {
    const veils = (prop: ArenaProp | null): number => {
      setCanvasFactory(recordingCanvas);
      const rec = canvasCtx(2);
      drawArena(rec.ctx, 144, 84, prop, 0, true);
      return rec.ops.filter((o) => o[0] === 'fillRect').length;
    };
    expect(veils('the-dark')).toBe(1);
    for (const prop of PROPS.filter((p) => p !== 'the-dark')) expect(veils(prop), String(prop)).toBe(0);
  });

  it('the arena\'s still part is one picture, painted once across 10 frames', () => {
    const made: [number, number][] = [];
    setCanvasFactory((w, h) => (made.push([w, h]), recordingCanvas(w, h)));
    let first = 0;
    for (let i = 0; i < 10; i++) {
      const rec = canvasCtx(2);
      drawArena(rec.ctx, 144, 84, 'bugs', i * 250, false);
      if (i === 0) first = made.length;
    }
    expect(made.filter(([w, h]) => w === 288 && h === 168)).toHaveLength(1);
    expect(made.length).toBe(first);
  });
});
