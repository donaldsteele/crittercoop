import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearPictures, drawPicture, finishPaint, hasPicture, picture, pictureBytes, pictureCount, pictureFailed, pictureInSlices, RETRY_MS, SOFT_CACHE_BYTES, SOFT_CACHE_MAX, setCanvasFactory,
} from './softCache';
import { SOFT_DENSITY_MAX } from './softKit';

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
  vi.restoreAllMocks();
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

  it('holds a busy screen: 300 small stills (each drawn in its own canvas\'s frame) and the world\'s pictures are each painted once across three frames', async () => {
    const stills = Array.from({ length: 300 }, () => vi.fn());
    const world = Array.from({ length: 200 }, () => vi.fn());
    for (let f = 0; f < 3; f++) {
      world.forEach((paint, i) => picture(`world${i}`, 64, 64, paint));
      await nextFrame();
      for (const [i, paint] of stills.entries()) {
        picture(`still${i}`, 24, 24, paint, 2);
        await nextFrame(); // each canvas draws in its own animation-frame callback
      }
    }
    for (const paint of [...stills, ...world]) expect(paint).toHaveBeenCalledTimes(1);
    expect(pictureCount()).toBe(500);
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

/** A canvas stand-in that can hear events (`contextlost`), with a context that can say whether it was lost. */
function eventCanvas(w: number, h: number): HTMLCanvasElement & { ctx: { lost: boolean } } {
  const ctx = { scale: vi.fn(), imageSmoothingEnabled: false, lost: false, isContextLost(): boolean { return this.lost; } };
  return Object.assign(new EventTarget(), { width: w, height: h, getContext: () => ctx, ctx }) as unknown as HTMLCanvasElement & { ctx: { lost: boolean } };
}

/** The next frame: a frame is one synchronous run of drawing, so a turn of the microtask queue ends it. */
const nextFrame = (): Promise<void> => Promise.resolve();

/** A square side whose picture (density 1) is about `share` of the byte budget. */
const sideFor = (share: number): number => Math.floor(Math.sqrt((SOFT_CACHE_BYTES * share) / 4));

describe('the byte budget', () => {
  it('counts each picture as its backing width × height × 4, and gives the bytes back when it goes', () => {
    picture('a', 10, 20, vi.fn(), 2);
    picture('b', 7, 3, vi.fn(), 1);
    expect(pictureBytes()).toBe(20 * 40 * 4 + 7 * 3 * 4);
    clearPictures('a');
    expect(pictureBytes()).toBe(7 * 3 * 4);
    clearPictures();
    expect(pictureBytes()).toBe(0);
  });

  it('is 48 MiB at density 2, scaled with the square of the density cap', () => {
    expect(SOFT_CACHE_BYTES).toBe(12 * 1024 * 1024 * SOFT_DENSITY_MAX ** 2);
  });

  it('drops the least recently used pictures down to the budget, a hit counting as a use', async () => {
    const s = sideFor(0.3);
    const a = picture('a', s, s, vi.fn())!;
    await nextFrame();
    const b = picture('b', s, s, vi.fn())!;
    await nextFrame();
    const c = picture('c', s, s, vi.fn())!;
    await nextFrame();
    picture('a', s, s, vi.fn()); // a hit: now the newest
    await nextFrame();
    picture('d', s, s, vi.fn());
    expect(pictureBytes()).toBeLessThanOrEqual(SOFT_CACHE_BYTES);
    expect([b.width, b.height]).toEqual([0, 0]);
    expect(a.width).toBe(s);
    expect(c.width).toBe(s);
    expect(pictureCount()).toBe(3);
  });

  it("never drops a picture the frame has used to make room for another of the same frame, and catches up next frame", async () => {
    const s = sideFor(0.45);
    const paints = [vi.fn(), vi.fn(), vi.fn()];
    const pics = paints.map((p, i) => picture(`big${i}`, s, s, p)!);
    expect(pictureBytes()).toBeGreaterThan(SOFT_CACHE_BYTES);
    // the same frame asks again: every picture is still there, none repainted
    paints.forEach((p, i) => expect(picture(`big${i}`, s, s, p)).toBe(pics[i]));
    paints.forEach((p) => expect(p).toHaveBeenCalledTimes(1));
    await nextFrame();
    picture('small', 4, 4, vi.fn());
    expect(pictureBytes()).toBeLessThanOrEqual(SOFT_CACHE_BYTES);
    expect([pics[0]!.width, pics[0]!.height]).toEqual([0, 0]);
  });

  it('still keeps the count cap within one frame', () => {
    for (let i = 0; i < SOFT_CACHE_MAX + 10; i++) picture(`n${i}`, 4, 4, vi.fn());
    expect(pictureCount()).toBe(SOFT_CACHE_MAX);
  });
});

describe('a lost context', () => {
  beforeEach(() => setCanvasFactory(eventCanvas));

  it('drops a picture whose canvas fires contextlost; the next use repaints it', () => {
    const paint = vi.fn();
    const first = picture('p', 10, 10, paint)!;
    first.dispatchEvent(new Event('contextlost'));
    expect(pictureCount()).toBe(0);
    expect(pictureBytes()).toBe(0);
    const again = picture('p', 10, 10, paint);
    expect(paint).toHaveBeenCalledTimes(2);
    expect(again).not.toBe(first);
  });

  it('repaints a picture whose context says it is lost when it is next used', () => {
    const paint = vi.fn();
    const first = picture('q', 10, 10, paint)! as ReturnType<typeof eventCanvas>;
    first.ctx.lost = true;
    const again = picture('q', 10, 10, paint);
    expect(paint).toHaveBeenCalledTimes(2);
    expect(again).not.toBe(first);
    expect(pictureCount()).toBe(1);
  });
});

describe('a picture that cannot be made', () => {
  it('is not tried again for RETRY_MS, then is', () => {
    let clock = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    const factory = vi.fn((w: number, h: number) => ({ width: w, height: h, getContext: () => null }) as unknown as HTMLCanvasElement);
    setCanvasFactory(factory);
    expect(picture('big', 400, 400, vi.fn())).toBeUndefined();
    expect(factory).toHaveBeenCalledTimes(1);
    const made = factory.mock.results[0]!.value as HTMLCanvasElement;
    expect([made.width, made.height]).toEqual([0, 0]); // the failed canvas is given back at once
    clock += RETRY_MS - 1;
    expect(picture('big', 400, 400, vi.fn())).toBeUndefined();
    expect(factory).toHaveBeenCalledTimes(1);
    // another picture is still tried
    picture('other', 4, 4, vi.fn());
    expect(factory).toHaveBeenCalledTimes(2);
    clock += 1;
    picture('big', 400, 400, vi.fn());
    expect(factory).toHaveBeenCalledTimes(3);
  });

  it('pictureFailed says so until it may be tried again', () => {
    let clock = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    setCanvasFactory(() => undefined);
    expect(pictureFailed('f', 1)).toBe(false);
    picture('f', 4, 4, vi.fn(), 1);
    expect(pictureFailed('f', 1)).toBe(true);
    expect(pictureFailed('f', 2)).toBe(false);
    clock = RETRY_MS;
    expect(pictureFailed('f', 1)).toBe(false);
  });

  it('is painted straight onto the caller meanwhile', () => {
    vi.spyOn(performance, 'now').mockImplementation(() => 0);
    setCanvasFactory(() => undefined);
    const paint = vi.fn();
    const ctx = { save: vi.fn(), restore: vi.fn(), translate: vi.fn(), drawImage: vi.fn() } as unknown as CanvasRenderingContext2D;
    drawPicture(ctx, 'x', 10, 10, 0, 0, paint);
    drawPicture(ctx, 'x', 10, 10, 0, 0, paint);
    expect(paint).toHaveBeenCalledTimes(2);
    expect(ctx.drawImage).not.toHaveBeenCalled();
  });
});

describe('drawPicture at another density', () => {
  it('takes the density to paint and blit at, defaulting to the screen soft density', () => {
    setDpr(2);
    const ctx = { drawImage: vi.fn() } as unknown as CanvasRenderingContext2D;
    drawPicture(ctx, 'dens', 10, 8, 1.4, 0, vi.fn(), 3);
    const call = (ctx.drawImage as ReturnType<typeof vi.fn>).mock.calls[0]!;
    expect([call[0].width, call[0].height]).toEqual([30, 24]);
    expect(call.slice(1)).toEqual([4 / 3, 0, 10, 8]);
    drawPicture(ctx, 'dens', 10, 8, 0, 0, vi.fn());
    expect((ctx.drawImage as ReturnType<typeof vi.fn>).mock.calls[1]![0].width).toBe(20);
  });
});

describe('pictureInSlices', () => {
  const slices = (n: number) => Array.from({ length: n }, () => vi.fn());

  it('paints one slice a call on one context, scaled and smoothed, and keeps the picture after the last', () => {
    const s = slices(3);
    expect(pictureInSlices('g', 10, 5, s, 2)).toBe(false);
    expect(hasPicture('g', 2)).toBe(false);
    expect(s.map((f) => f.mock.calls.length)).toEqual([1, 0, 0]);
    const g = s[0]!.mock.calls[0]![0] as CanvasRenderingContext2D;
    expect(g.scale).toHaveBeenCalledWith(2, 2);
    expect(g.imageSmoothingEnabled).toBe(true);
    expect(pictureInSlices('g', 10, 5, s, 2)).toBe(false);
    expect(pictureInSlices('g', 10, 5, s, 2)).toBe(true);
    expect(s.map((f) => f.mock.calls[0]![0])).toEqual([g, g, g]);
    expect(hasPicture('g', 2)).toBe(true);
    expect(hasPicture('g', 1)).toBe(false);
    const pic = picture('g', 10, 5, vi.fn(), 2)!;
    expect([pic.width, pic.height]).toEqual([20, 10]);
    expect(pictureBytes()).toBe(20 * 10 * 4);
    // done: no more painting
    expect(pictureInSlices('g', 10, 5, s, 2)).toBe(true);
    expect(s.map((f) => f.mock.calls.length)).toEqual([1, 1, 1]);
  });

  it('is done at once when the picture was made whole meanwhile, and gives back its half-painted canvas', () => {
    const made: HTMLCanvasElement[] = [];
    setCanvasFactory((w, h) => {
      const c = stubCanvas(w, h);
      made.push(c);
      return c;
    });
    const s = slices(2);
    pictureInSlices('h', 4, 4, s);
    const whole = picture('h', 4, 4, vi.fn())!;
    expect(pictureInSlices('h', 4, 4, s)).toBe(true);
    expect(s[1]).not.toHaveBeenCalled();
    expect(picture('h', 4, 4, vi.fn())).toBe(whole);
    expect(made).toHaveLength(2);
    expect([made[0]!.width, made[0]!.height]).toEqual([0, 0]);
  });

  it('is done at once (nothing to wait for) when no picture can be made', () => {
    setCanvasFactory(() => undefined);
    const s = slices(2);
    expect(pictureInSlices('n', 4, 4, s)).toBe(true);
    expect(s[0]).not.toHaveBeenCalled();
  });

  it('starts again on a lost context', () => {
    setCanvasFactory(eventCanvas);
    const s = slices(2);
    pictureInSlices('l', 4, 4, s);
    const g = s[0]!.mock.calls[0]![0] as { lost: boolean };
    g.lost = true;
    expect(pictureInSlices('l', 4, 4, s)).toBe(false);
    expect(s[0]).toHaveBeenCalledTimes(2);
    expect(s[1]).not.toHaveBeenCalled();
    expect(pictureInSlices('l', 4, 4, s)).toBe(true);
  });

  it('keeps at most two half-painted pictures, giving back the oldest', () => {
    const made: HTMLCanvasElement[] = [];
    setCanvasFactory((w, h) => {
      const c = stubCanvas(w, h);
      made.push(c);
      return c;
    });
    for (const k of ['p1', 'p2', 'p3']) pictureInSlices(k, 4, 4, slices(2));
    expect(made.map((c) => c.width)).toEqual([0, 4, 4]);
    clearPictures();
    expect(made.map((c) => c.width)).toEqual([0, 0, 0]);
  });
});

describe('finishPaint', () => {
  it('draws the canvas once onto a 1 × 1 canvas, made the first time and kept (made again after a new factory)', () => {
    const made: [number, number, ReturnType<typeof vi.fn>][] = [];
    const factory = (w: number, h: number): HTMLCanvasElement => {
      const drawImage = vi.fn();
      made.push([w, h, drawImage]);
      return { width: w, height: h, getContext: () => ({ drawImage }) } as unknown as HTMLCanvasElement;
    };
    setCanvasFactory(factory);
    const a = stubCanvas(30, 20), b = stubCanvas(8, 8);
    finishPaint(a);
    finishPaint(b);
    expect(made.map(([w, h]) => [w, h])).toEqual([[1, 1]]);
    expect(made[0]![2].mock.calls).toEqual([[a, 0, 0, 1, 1], [b, 0, 0, 1, 1]]);
    setCanvasFactory(factory);
    finishPaint(a);
    expect(made).toHaveLength(2);
    expect(made[1]![2]).toHaveBeenCalledWith(a, 0, 0, 1, 1);
  });

  it('does nothing (and does not throw) when no canvas can be made, or the canvas cannot be drawn from', () => {
    setCanvasFactory(() => undefined);
    expect(() => finishPaint(stubCanvas(4, 4))).not.toThrow();
    setCanvasFactory(() => ({ width: 1, height: 1, getContext: () => ({ drawImage: () => { throw new Error('broken'); } }) }) as unknown as HTMLCanvasElement);
    expect(() => finishPaint(stubCanvas(4, 4))).not.toThrow();
  });
});
