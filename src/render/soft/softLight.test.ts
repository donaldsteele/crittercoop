import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SeasonKey } from '../../data/seasons';
import { recordingCtx } from '../../test/recordingCtx';
import { clearPictures, pictureCount, setCanvasFactory } from './softCache';
import { drawLight } from './softLight';

const SEASONS: readonly (SeasonKey | undefined)[] = [undefined, 'spring', 'summer', 'autumn', 'winter'];

function recordingCanvas(w: number, h: number): HTMLCanvasElement {
  const { ctx } = recordingCtx();
  return { width: w, height: h, getContext: () => ctx } as unknown as HTMLCanvasElement;
}

const setDpr = (v: number): void => {
  Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: v });
};

beforeEach(() => clearPictures());
afterEach(() => {
  setCanvasFactory(undefined);
  clearPictures();
  setDpr(1);
});

describe('drawLight', () => {
  for (const view of [{ w: 360, h: 740 }, { w: 1200, h: 500 }]) {
    it(`records nothing outside a ${view.w}×${view.h} view, with a picture and without, at density 1 and 2`, () => {
      for (const dpr of [1, 2]) for (const factory of [recordingCanvas, () => undefined]) {
        setDpr(dpr);
        setCanvasFactory(factory);
        for (const season of SEASONS) {
          const { ctx, ops, bounds } = recordingCtx();
          drawLight(ctx, view, season);
          expect(ops.length).toBeGreaterThan(0);
          const b = bounds()!;
          expect(b.x0).toBeGreaterThanOrEqual(0);
          expect(b.y0).toBeGreaterThanOrEqual(0);
          expect(b.x1).toBeLessThanOrEqual(view.w);
          expect(b.y1).toBeLessThanOrEqual(view.h);
        }
      }
    });
  }

  it('keeps one picture per view size and season, and leaves the blend mode as it found it', () => {
    setCanvasFactory(recordingCanvas);
    const { ctx, ops } = recordingCtx();
    ctx.globalCompositeOperation = 'source-over';
    drawLight(ctx, { w: 360, h: 740 }, 'summer');
    const n = pictureCount();
    drawLight(ctx, { w: 360, h: 740 }, 'summer');
    drawLight(ctx, { w: 360, h: 740 }, undefined);
    expect(pictureCount()).toBe(n);
    drawLight(ctx, { w: 360, h: 740 }, 'winter');
    drawLight(ctx, { w: 390, h: 844 }, 'summer');
    expect(pictureCount()).toBe(n + 2);
    expect(ctx.globalCompositeOperation).toBe('source-over');
    expect(ops.filter((o) => o[0] === 'drawImage')).toHaveLength(5);
  });
});
