import { describe, expect, it } from 'vitest';
import { SPECIES } from '../data';
import { recordingCtx } from '../test/recordingCtx';
import { ADULT_SIZE, BABY_SIZE } from './sprites';

// Every hat is drawn in the soft style (soft art, phase 2): the pixel hat sheets and their anchors are gone (the old
// cells and anchors are kept for the dev gallery only, in art/old/).

/** A canvas stand-in whose 2D context records (and draws nothing), so pictures can be made in jsdom. */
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
/** The ops with each picture named by the order it first appears, so two drawings of the same pictures compare equal. */
const named = (ops: unknown[][]): unknown[][] => {
  const seen: unknown[] = [];
  return ops.map((o) => o.map((v) => (typeof v === 'object' && v !== null && 'getContext' in v ? `picture ${seen.includes(v) ? seen.indexOf(v) : seen.push(v) - 1}` : v)));
};

const { drawHat, drawHatIcon } = await import('./hats');
const { setCanvasFactory } = await import('./soft/softCache');
const { drawSoftHat, drawSoftHatIcon } = await import('./soft/softHats');

describe('soft hats', () => {
  it('drawHat draws a soft species\' hat with softHats in the pet\'s square (its stage\'s side × s)', () => {
    setCanvasFactory(recordingCanvas);
    for (const [id, key, stage, frame, flip] of [[4, 'fox', 'adult', 'happy', false], [5, 'owl', 'baby', 'idle0', true], [10, 'slime', 'adult', 'sleep', true], [3, 'bogalotl', 'baby', 'sad', false]] as const) {
      const got = canvasCtx(2), want = canvasCtx(2);
      drawHat(got.ctx, id, key, stage, frame, 5, 7, 3, flip);
      expect(drawSoftHat(want.ctx, id, key, stage, frame, 5, 7, (stage === 'adult' ? ADULT_SIZE : BABY_SIZE) * 3, flip)).toBe(true);
      expect(got.ops.filter((o) => o[0] === 'drawImage'), `${key} ${stage}`).toHaveLength(1);
      expect(named(got.ops), `${key} ${stage}`).toEqual(named(want.ops));
    }
    setCanvasFactory(undefined);
  });

  it('drawHat draws nothing for an unknown hat id (0, 23, 99, NaN) on any species, or for an unknown species', () => {
    setCanvasFactory(recordingCanvas);
    const rec = canvasCtx(2);
    for (const id of [0, 23, 99, NaN]) for (const s of SPECIES) for (const stage of ['baby', 'adult'] as const) drawHat(rec.ctx, id, s.key, stage, 'idle0', 0, 0, 2, false);
    drawHat(rec.ctx, 1, 'nope', 'adult', 'idle0', 0, 0, 2, false);
    expect(rec.ops).toEqual([]);
    setCanvasFactory(undefined);
  });

  it('drawHatIcon draws the soft icon in the 12 layout px square at scale; an unknown id draws nothing', () => {
    setCanvasFactory(recordingCanvas);
    const got = canvasCtx(2), want = canvasCtx(2);
    drawHatIcon(got.ctx, 2, 3, 4, 2);
    for (const id of [0, 23, 99, NaN]) drawHatIcon(got.ctx, id, 3, 4, 2);
    drawSoftHatIcon(want.ctx, 2, 3, 4, 24);
    expect(got.ops.filter((o) => o[0] === 'drawImage')).toHaveLength(1);
    expect(named(got.ops)).toEqual(named(want.ops));
    const [, , x, y, w, h] = got.ops.find((o) => o[0] === 'drawImage')! as [string, unknown, number, number, number, number];
    expect([x, y, w, h]).toEqual([3, 4, 24, 24]);
    setCanvasFactory(undefined);
  });
});
