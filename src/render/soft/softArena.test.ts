import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fillCtx } from '../../test/fillCtx';
import { recordingCtx } from '../../test/recordingCtx';
import { ARENA_PROPS, drawArena, type ArenaProp } from '../sparArt';
import { paintArenaProp } from './softArena';
import { clearPictures, setCanvasFactory } from './softCache';

// The spar arena in the soft style (soft art phase 3), with every event prop.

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

/** Everything a frame does, painted straight (no pictures can be made), as one string. */
function frame(draw: (g: CanvasRenderingContext2D) => void): string {
  setCanvasFactory(() => undefined);
  const rec = recordingCtx();
  draw(rec.ctx);
  return JSON.stringify(rec.ops);
}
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
