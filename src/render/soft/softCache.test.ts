import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearPictures, drawPicture, picture, pictureCount, SOFT_CACHE_MAX, setCanvasFactory } from './softCache';

/** A canvas stand-in: sized, with a 2D context that records nothing. */
function stubCanvas(w: number, h: number): HTMLCanvasElement {
  const g = { scale: vi.fn(), imageSmoothingEnabled: false };
  return { width: w, height: h, getContext: () => g } as unknown as HTMLCanvasElement;
}

const setDpr = (v: number): void => {
  Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: v });
};

beforeEach(() => {
  clearPictures();
  setCanvasFactory(stubCanvas);
  setDpr(1);
});
afterEach(() => {
  setCanvasFactory(undefined);
  clearPictures();
  setDpr(1);
});

describe('picture', () => {
  it('paints once per key and gives back the same canvas', () => {
    const paint = vi.fn();
    const a = picture('a', 10, 10, paint);
    const b = picture('a', 10, 10, paint);
    expect(paint).toHaveBeenCalledTimes(1);
    expect(a).toBeDefined();
    expect(b).toBe(a);
  });

  it('is density times bigger, with smoothing on and the context scaled', () => {
    let seen: CanvasRenderingContext2D | undefined;
    const c = picture('d2', 10, 10, (g) => { seen = g; }, 2)!;
    expect([c.width, c.height]).toEqual([20, 20]);
    expect(seen!.imageSmoothingEnabled).toBe(true);
    expect(seen!.scale).toHaveBeenCalledWith(2, 2);
  });

  it('keeps a picture per density', () => {
    const paint = vi.fn();
    const a = picture('k', 10, 10, paint, 1);
    const b = picture('k', 10, 10, paint, 2);
    expect(paint).toHaveBeenCalledTimes(2);
    expect(b).not.toBe(a);
  });

  it('is undefined with no 2D context, and drawPicture paints straight onto the caller', () => {
    setCanvasFactory(() => undefined);
    const paint = vi.fn();
    expect(picture('x', 10, 10, paint)).toBeUndefined();
    expect(paint).not.toHaveBeenCalled();
    const ctx = { save: vi.fn(), restore: vi.fn(), translate: vi.fn(), drawImage: vi.fn() } as unknown as CanvasRenderingContext2D;
    drawPicture(ctx, 'x', 10, 10, 5, 6, paint);
    expect(paint).toHaveBeenCalledTimes(1);
    expect(paint).toHaveBeenCalledWith(ctx);
    expect(ctx.translate).toHaveBeenCalledWith(5, 6);
    expect(ctx.drawImage).not.toHaveBeenCalled();
    expect((ctx.save as ReturnType<typeof vi.fn>).mock.calls.length).toBe((ctx.restore as ReturnType<typeof vi.fn>).mock.calls.length);
  });

  it('is undefined when the factory canvas has no 2D context', () => {
    setCanvasFactory((w, h) => ({ width: w, height: h, getContext: () => null }) as unknown as HTMLCanvasElement);
    expect(picture('n', 4, 4, vi.fn())).toBeUndefined();
  });
});

describe('drawPicture', () => {
  it('blits at the nearest device pixel', () => {
    setDpr(2);
    const ctx = { drawImage: vi.fn() } as unknown as CanvasRenderingContext2D;
    drawPicture(ctx, 'blit', 10, 8, 10.3, 20.74, vi.fn());
    const call = (ctx.drawImage as ReturnType<typeof vi.fn>).mock.calls[0]!;
    expect(call[0]).toBeDefined();
    expect(call.slice(1)).toEqual([10.5, 20.5, 10, 8]);
  });
});

describe('whole device pixels', () => {
  it('rounds the backing up and blits at its own size', () => {
    setDpr(1.5);
    const ctx = { drawImage: vi.fn() } as unknown as CanvasRenderingContext2D;
    drawPicture(ctx, 'odd', 11, 7, 0, 0, vi.fn());
    const call = (ctx.drawImage as ReturnType<typeof vi.fn>).mock.calls[0]!;
    expect([call[0].width, call[0].height]).toEqual([17, 11]);
    expect(call[3]).toBeCloseTo(17 / 1.5);
    expect(call[4]).toBeCloseTo(11 / 1.5);
  });

  it('zeroes an evicted canvas', () => {
    const first = picture('first', 4, 4, vi.fn())!;
    for (let i = 0; i < SOFT_CACHE_MAX; i++) picture(`e${i}`, 4, 4, vi.fn());
    expect([first.width, first.height]).toEqual([0, 0]);
  });
});

describe('the cache bound', () => {
  it('stays at or under the bound and still gives pictures', () => {
    for (let i = 0; i < SOFT_CACHE_MAX * 3; i++) expect(picture(`p${i}`, 4, 4, vi.fn())).toBeDefined();
    expect(pictureCount()).toBeLessThanOrEqual(SOFT_CACHE_MAX);
    const paint = vi.fn();
    expect(picture('late', 4, 4, paint)).toBeDefined();
    expect(picture('late', 4, 4, paint)).toBeDefined();
    expect(paint).toHaveBeenCalledTimes(1);
  });

  it('drops the least recently used first', () => {
    const paint = vi.fn();
    picture('keep', 4, 4, paint);
    for (let i = 0; i < SOFT_CACHE_MAX - 1; i++) picture(`f${i}`, 4, 4, vi.fn());
    picture('keep', 4, 4, paint); // touched: now the newest
    picture('one-more', 4, 4, vi.fn());
    picture('keep', 4, 4, paint);
    expect(paint).toHaveBeenCalledTimes(1);
  });

  it('clearPictures drops by prefix, or all', () => {
    picture('a:1', 4, 4, vi.fn());
    picture('a:2', 4, 4, vi.fn());
    picture('b:1', 4, 4, vi.fn());
    clearPictures('a:');
    expect(pictureCount()).toBe(1);
    clearPictures();
    expect(pictureCount()).toBe(0);
  });
});
