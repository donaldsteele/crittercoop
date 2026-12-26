import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { drawGameSprite } from '../../render/gameArt';
import { canvasDensity, clearPictures, setCanvasFactory } from '../../render/soft/softCache';
import { recordingCtx } from '../../test/recordingCtx';
import { FIRST_PAINT_MS, FIRST_PAINT_STALE_MS } from './firstPaint';
import { SPECIES } from '../../data';
import { petTones, type PetPaint } from '../../render/soft/softPet';
import { drawSoftPet } from '../../render/soft/softPetDraw';
import { ADULT_SIZE } from '../../render/sprites';
import { PET_CANVASES, feetY } from '../layout';
import { CANVAS_DENSITY, PixelCanvas } from './PixelCanvas';

type Call = [kind: 'down' | 'move' | 'up', x: number, y: number];

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null); // jsdom has no canvas
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/**
 * A 120×96 canvas laid out at (10, 20) with a 4 px border around a 240×192 content box (scale 2), as a game canvas
 * is. jsdom does no layout, so the box and pointer capture are stubbed on the element.
 */
function setup(): { el: HTMLCanvasElement; calls: Call[] } {
  const calls: Call[] = [];
  render(<PixelCanvas width={120} height={96} label="Game" draw={() => {}} onPointer={(...c) => calls.push(c)} />);
  const el = screen.getByRole<HTMLCanvasElement>('img', { name: 'Game' });
  const box = { left: 10, top: 20, width: 248, height: 200, right: 258, bottom: 220, x: 10, y: 20 };
  el.getBoundingClientRect = () => ({ ...box, toJSON: () => box }) as DOMRect;
  const set = (name: string, value: number): void => {
    Object.defineProperty(el, name, { configurable: true, value });
  };
  set('clientLeft', 4);
  set('clientTop', 4);
  set('clientWidth', 240);
  set('clientHeight', 192);
  const captured = new Set<number>();
  el.setPointerCapture = (id: number) => void captured.add(id);
  el.releasePointerCapture = (id: number) => void captured.delete(id);
  el.hasPointerCapture = (id: number) => captured.has(id);
  return { el, calls };
}

describe('PixelCanvas pointer', () => {
  it('maps a point inside the border to canvas pixels', () => {
    const { el, calls } = setup();
    // The content box starts at (10 + 4, 20 + 4); 40 px in at scale 2 is canvas pixel 20.
    fireEvent.pointerDown(el, { pointerId: 1, button: 0, clientX: 14 + 40, clientY: 24 + 30 });
    expect(calls).toEqual([['down', 20, 15]]);
    // The top-left content pixel is (0, 0), not (2, 2).
    fireEvent.pointerMove(el, { pointerId: 1, button: -1, clientX: 14, clientY: 24 });
    expect(calls.at(-1)).toEqual(['move', 0, 0]);
  });

  it('ignores a non-primary button on pointer down', () => {
    const { el, calls } = setup();
    fireEvent.pointerDown(el, { pointerId: 1, button: 2, clientX: 54, clientY: 54 });
    fireEvent.pointerDown(el, { pointerId: 1, button: 1, clientX: 54, clientY: 54 });
    fireEvent.pointerMove(el, { pointerId: 1, button: -1, clientX: 60, clientY: 54 });
    expect(calls).toEqual([]);
  });

  it('a move without a press is a hover, not a drag', () => {
    const { el, calls } = setup();
    fireEvent.pointerMove(el, { pointerId: 1, button: -1, clientX: 60, clientY: 54 });
    expect(calls).toEqual([]);
  });

  it('pointer up ends the drag', () => {
    const { el, calls } = setup();
    fireEvent.pointerDown(el, { pointerId: 1, button: 0, clientX: 54, clientY: 54 });
    fireEvent.pointerUp(el, { pointerId: 1, button: 0, clientX: 54, clientY: 54 });
    expect(calls.map(([k]) => k)).toEqual(['down', 'up']);
  });

  it('pointer cancel ends the drag', () => {
    const { el, calls } = setup();
    fireEvent.pointerDown(el, { pointerId: 1, button: 0, clientX: 54, clientY: 54 });
    fireEvent.pointerCancel(el, { pointerId: 1, button: 0, clientX: 54, clientY: 54 });
    expect(calls.map(([k]) => k)).toEqual(['down', 'up']);
  });

  it('a lift on a canvas with no size still ends the drag', () => {
    const { el, calls } = setup();
    fireEvent.pointerDown(el, { pointerId: 1, button: 0, clientX: 54, clientY: 54 });
    Object.defineProperty(el, 'clientWidth', { configurable: true, value: 0 });
    fireEvent.pointerUp(el, { pointerId: 1, button: 0, clientX: 54, clientY: 54 });
    expect(calls).toEqual([['down', 20, 15], ['up', 0, 0]]);
  });
});

describe('PixelCanvas label', () => {
  it('a named canvas is an image with that name', () => {
    const { container } = render(<PixelCanvas width={16} height={16} label="Owl baby" draw={() => {}} />);
    const el = container.querySelector('canvas')!;
    expect(el.getAttribute('role')).toBe('img');
    expect(el.getAttribute('aria-label')).toBe('Owl baby');
    expect(el.hasAttribute('aria-hidden')).toBe(false);
  });

  it('an empty label makes the canvas decorative: hidden, with no role or name', () => {
    const { container } = render(<PixelCanvas width={16} height={16} label="" draw={() => {}} />);
    const el = container.querySelector('canvas')!;
    expect(el.getAttribute('aria-hidden')).toBe('true');
    expect(el.hasAttribute('role')).toBe(false);
    expect(el.hasAttribute('aria-label')).toBe(false);
  });
});

describe('PixelCanvas density', () => {
  // Changed (soft art phase 3, task 6): this also pinned that a canvas given a density is not a soft-canvas. The crisp
  // canvas (smoothing off, for the pixel sheets) is gone: every canvas is smooth, and has the class.
  it('sizes the backing store by density', () => {
    render(<PixelCanvas width={100} height={60} label="D" density={1.5} draw={() => {}} />);
    const el = screen.getByRole<HTMLCanvasElement>('img', { name: 'D' });
    expect([el.width, el.height]).toEqual([150, 90]);
    expect(el.classList.contains('soft-canvas')).toBe(true);
  });

  // Replaced (soft art phase 3, task 6): "smooth adds the soft-canvas class". There is no crisp canvas left to tell apart.
  it('every canvas has the soft-canvas class, soft or at a set density', () => {
    render(<PixelCanvas width={100} height={60} label="S" density={2} draw={() => {}} />);
    render(<PixelCanvas width={100} height={60} label="T" soft draw={() => {}} />);
    expect(screen.getByRole('img', { name: 'S' }).classList.contains('soft-canvas')).toBe(true);
    expect(screen.getByRole('img', { name: 'T' }).classList.contains('soft-canvas')).toBe(true);
  });

  it.each([1, 2])('keeps pointer points in canvas pixels at density %i', (density) => {
    const calls: Call[] = [];
    render(<PixelCanvas width={120} height={96} label="P" density={density} draw={() => {}} onPointer={(...c) => calls.push(c)} />);
    const el = screen.getByRole<HTMLCanvasElement>('img', { name: 'P' });
    const box = { left: 0, top: 0, width: 240, height: 192, right: 240, bottom: 192, x: 0, y: 0 };
    el.getBoundingClientRect = () => ({ ...box, toJSON: () => box }) as DOMRect;
    for (const [n, v] of [['clientLeft', 0], ['clientTop', 0], ['clientWidth', 240], ['clientHeight', 192]] as const) Object.defineProperty(el, n, { configurable: true, value: v });
    el.setPointerCapture = () => {};
    fireEvent.pointerDown(el, { pointerId: 1, button: 0, clientX: 40, clientY: 30 });
    expect(calls).toEqual([['down', 20, 15]]);
  });


});

describe('PixelCanvas frame rate', () => {
  /** A 2D context that does nothing; the loop only needs these calls. */
  const stubCtx = (): CanvasRenderingContext2D =>
    ({ setTransform: () => {}, clearRect: () => {}, imageSmoothingEnabled: false }) as unknown as CanvasRenderingContext2D;
  let hidden = false;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => setTimeout(() => cb(performance.now()), 10) as unknown as number);
    vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id));
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => stubCtx()) as never);
    hidden = false;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    delete (document as { hidden?: boolean }).hidden;
  });

  // Replaced (soft art phase 3, task 6): "smooth paints with smoothing on and otherwise off". The crisp canvas, for the
  // pixel sheets, went with them.
  it('every canvas paints with smoothing on, soft or at a set density', () => {
    const smoothing: boolean[] = [];
    const ctx = { setTransform: () => {}, clearRect: () => {}, set imageSmoothingEnabled(v: boolean) { smoothing.push(v); } };
    const getContext = vi.mocked(HTMLCanvasElement.prototype.getContext);
    getContext.mockImplementation((() => ctx) as never);
    render(<PixelCanvas width={10} height={10} label="" soft draw={() => {}} />);
    render(<PixelCanvas width={10} height={10} label="" density={2} draw={() => {}} />);
    expect(smoothing).toEqual([true, true]);
    getContext.mockImplementation((() => stubCtx()) as never); // back to the block's own stub
  });

  it('with maxFps 30, two frames 10 ms apart draw once; without it every frame draws', () => {
    let capped = 0;
    let free = 0;
    render(<PixelCanvas width={16} height={16} label="" maxFps={30} draw={() => capped++} />);
    render(<PixelCanvas width={16} height={16} label="" draw={() => free++} />);
    expect([capped, free]).toEqual([1, 1]);
    vi.advanceTimersByTime(10); // one frame, 10 ms on
    expect([capped, free]).toEqual([1, 2]);
    vi.advanceTimersByTime(30); // 40 ms in: a capped frame is due again
    expect(capped).toBe(2);
    expect(free).toBe(5);
  });

  it('with maxFps the loop stops while document.hidden and restarts on visible', () => {
    let n = 0;
    render(<PixelCanvas width={16} height={16} label="" maxFps={30} draw={() => n++} />);
    vi.advanceTimersByTime(100);
    const before = n;
    expect(before).toBeGreaterThan(1);
    hidden = true;
    document.dispatchEvent(new Event('visibilitychange'));
    vi.advanceTimersByTime(500);
    expect(n).toBe(before);
    hidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
    vi.advanceTimersByTime(100);
    expect(n).toBeGreaterThan(before);
  });

  it('ready: while it says no, the canvas keeps its last frame (no clear, no draw), asked again each animation frame', () => {
    const cleared: number[] = [];
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockImplementation((() => ({ ...stubCtx(), clearRect: () => cleared.push(1) })) as never);
    let ok = false;
    let asked = 0;
    let drawn = 0;
    const ready = (): boolean => {
      asked++;
      return ok;
    };
    render(<PixelCanvas width={16} height={16} label="" maxFps={30} ready={ready} draw={() => drawn++} />);
    expect([asked, drawn, cleared.length]).toEqual([1, 0, 0]);
    vi.advanceTimersByTime(10); // the next animation frame, though no capped frame would be due yet
    expect([asked, drawn]).toEqual([2, 0]);
    ok = true;
    vi.advanceTimersByTime(10);
    expect([asked, drawn, cleared.length]).toEqual([3, 1, 1]);
    vi.advanceTimersByTime(10); // capped again: 10 ms after a drawn frame is not due
    expect([asked, drawn]).toEqual([3, 1]);
  });

  it('ready is asked with the canvas\'s context, its transform already set as draw will get it', () => {
    const transforms: number[][] = [];
    const ctx = { setTransform: (...m: number[]) => transforms.push(m), clearRect: () => {}, imageSmoothingEnabled: false } as unknown as CanvasRenderingContext2D;
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockImplementation((() => ctx) as never);
    const asked: [CanvasRenderingContext2D, number][] = [];
    render(<PixelCanvas width={16} height={16} label="" density={3} ready={(c) => (asked.push([c, transforms.length]), false)} draw={() => {}} />);
    expect(asked).toHaveLength(1);
    expect(asked[0]![0]).toBe(ctx);
    expect(asked[0]![1]).toBe(1);
    expect(transforms[0]).toEqual([3, 0, 0, 3, 0, 0]);
  });

  it('passes tabIndex and onKeyDown to the canvas', () => {
    const keys: string[] = [];
    const { container } = render(<PixelCanvas width={16} height={16} label="Yard" tabIndex={0} onKeyDown={(e) => keys.push(e.key)} draw={() => {}} />);
    const el = container.querySelector('canvas')!;
    expect(el.tabIndex).toBe(0);
    fireEvent.keyDown(el, { key: 'ArrowUp' });
    expect(keys).toEqual(['ArrowUp']);
  });
});

describe('PixelCanvas soft (screen sharpness)', () => {
  type Ctx = CanvasRenderingContext2D;
  let transforms: number[][];
  let ctx: Ctx;
  let observers: Array<() => void>;
  let cssWidth = 0;
  const dpr = (v: number): void => {
    vi.stubGlobal('devicePixelRatio', v);
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => setTimeout(() => cb(performance.now()), 10) as unknown as number);
    vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id));
    transforms = [];
    observers = [];
    cssWidth = 0;
    ctx = {
      setTransform: (...m: number[]) => transforms.push(m), clearRect: () => {}, imageSmoothingEnabled: false,
      drawImage: () => {},
    } as unknown as Ctx;
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockImplementation((() => ctx) as never);
    Object.defineProperty(HTMLCanvasElement.prototype, 'clientWidth', { configurable: true, get: () => cssWidth });
    vi.stubGlobal('ResizeObserver', class { constructor(cb: () => void) { observers.push(cb); } observe(): void {} disconnect(): void {} });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    delete (HTMLCanvasElement.prototype as { clientWidth?: number }).clientWidth;
  });

  const backing = (name: string): [number, number] => {
    const el = screen.getByRole<HTMLCanvasElement>('img', { name });
    return [el.width, el.height];
  };

  it.each([[2, 512], [1, 256]])('a 128-unit canvas laid out at 256 CSS px is backed at %i dpr with %i px', (d, px) => {
    dpr(d);
    cssWidth = 256;
    render(<PixelCanvas width={128} height={64} label="K" soft draw={() => {}} />);
    expect(backing('K')).toEqual([px, px / 2]);
    expect(screen.getByRole('img', { name: 'K' }).classList.contains('soft-canvas')).toBe(true);
  });

  it('with no CSS width it uses CANVAS_DENSITY, and re-measures on a resize without leaving the units', () => {
    dpr(2);
    render(<PixelCanvas width={128} height={64} label="K" soft draw={() => {}} />);
    expect(backing('K')).toEqual([128 * CANVAS_DENSITY, 64 * CANVAS_DENSITY]);
    cssWidth = 256;
    act(() => observers.forEach((o) => o()));
    expect(backing('K')).toEqual([512, 256]);
    expect(transforms.at(-1)).toEqual([4, 0, 0, 4, 0, 0]); // units stay 128 × 64
  });

  it('a padded canvas (a framed move icon) is backed for its content box, not its padding', () => {
    dpr(2);
    cssWidth = 32; // the client width holds the padding
    render(<PixelCanvas width={8} height={8} label="M" soft draw={() => {}} style={{ padding: '2px' }} />);
    expect(backing('M')).toEqual([56, 56]); // 28 CSS px of content at 2 device px each
    expect(transforms.at(-1)).toEqual([7, 0, 0, 7, 0, 0]);
  });

  it('caps the backing width at 2048', () => {
    dpr(2);
    cssWidth = 4000;
    render(<PixelCanvas width={128} height={64} label="K" soft draw={() => {}} />);
    expect(backing('K')[0]).toBeLessThanOrEqual(2048);
  });

  it('draws again at once after a backing change, and canvasDensity(ctx) is k', () => {
    dpr(2);
    cssWidth = 256;
    const seen: number[] = [];
    render(<PixelCanvas width={128} height={64} label="K" soft draw={(c) => seen.push(canvasDensity(c))} />);
    expect(seen.at(-1)).toBe(4);
    cssWidth = 128;
    const before = seen.length;
    act(() => observers.forEach((o) => o()));
    expect(seen.length).toBeGreaterThan(before);
    expect(seen.at(-1)).toBe(2);
  });

  it('keeps pointer points in canvas units at any k', () => {
    dpr(2);
    cssWidth = 256;
    const calls: Call[] = [];
    render(<PixelCanvas width={128} height={64} label="P" soft draw={() => {}} onPointer={(...c) => calls.push(c)} />);
    const el = screen.getByRole<HTMLCanvasElement>('img', { name: 'P' });
    const box = { left: 0, top: 0, width: 256, height: 128, right: 256, bottom: 128, x: 0, y: 0 };
    el.getBoundingClientRect = () => ({ ...box, toJSON: () => box }) as DOMRect;
    for (const [n, v] of [['clientLeft', 0], ['clientTop', 0], ['clientHeight', 128]] as const) Object.defineProperty(el, n, { configurable: true, value: v });
    el.setPointerCapture = () => {};
    fireEvent.pointerDown(el, { pointerId: 1, button: 0, clientX: 40, clientY: 30 });
    expect(calls).toEqual([['down', 20, 15]]);
  });

  it('the first draw of a laid-out soft canvas already sees the measured backing', () => {
    dpr(2);
    cssWidth = 256;
    const sizes: number[] = [];
    render(<PixelCanvas width={128} height={64} label="K" soft draw={(c) => sizes.push(c.canvas?.width ?? (screen.getByRole<HTMLCanvasElement>('img', { name: 'K' }).width))} />);
    expect(sizes[0]).toBe(512);
  });

  it('re-measures when the pixel ratio changes with no resize, and stops listening on unmount', () => {
    dpr(2);
    cssWidth = 256;
    const mqs: Array<{ media: string; fire: () => void; removed: boolean }> = [];
    vi.stubGlobal('matchMedia', (media: string) => {
      const mq = { media, removed: false, fire: () => {} } as { media: string; fire: () => void; removed: boolean };
      mqs.push(mq);
      return { media, addEventListener: (_: string, cb: () => void) => { mq.fire = cb; }, removeEventListener: () => { mq.removed = true; }, matches: false };
    });
    const { unmount } = render(<PixelCanvas width={128} height={64} label="K" soft draw={() => {}} />);
    expect(backing('K')).toEqual([512, 256]);
    dpr(1);
    act(() => mqs[0]!.fire());
    expect(backing('K')).toEqual([256, 128]);
    expect(mqs.length).toBeGreaterThan(1); // armed again
    act(() => unmount());
    expect(mqs.every((m) => m.removed)).toBe(true);
  });

  // The pet page's canvas (PET_CANVASES.pet, 120 × 128) as laid out at 320, 360, 390 and 412 CSS px wide (measured in
  // the built app: 264, 304, 334 and 356 CSS px). ceil(128 × k) is not 128 × ceil(120 × k) ÷ 120 at most of them, so
  // with a scale per axis the pet's square picture (made at the larger) landed narrower than itself and was resampled.
  it.each([[264, 1], [264, 2], [304, 1], [304, 2], [334, 2], [356, 2]])(
    'a pet on the pet page\'s canvas laid out %i CSS px wide at %i dpr is blitted 1:1 on both axes',
    (css, d) => {
      dpr(d);
      cssWidth = css;
      clearPictures();
      setCanvasFactory((w, h) => ({ width: w, height: h, getContext: () => recordingCtx().ctx }) as unknown as HTMLCanvasElement);
      const { w, h, base } = PET_CANVASES.pet;
      const rec = recordingCtx();
      ctx = rec.ctx;
      vi.mocked(HTMLCanvasElement.prototype.getContext).mockImplementation((() => ctx) as never);
      const fox = SPECIES.find((s) => s.key === 'fox')!;
      const p: PetPaint = { stage: 'adult', frame: 'idle0', tones: petTones(fox.forms[0]!), pattern: 0 };
      const size = ADULT_SIZE * base;
      const scales: [number, number][] = [];
      const draw = (c: Ctx): void => {
        const t = c.getTransform();
        scales.push([t.a, t.d]);
        drawSoftPet(c, 'fox', p, 1, Math.round((w - size) / 2), feetY('pet') - size, size);
      };
      try {
        render(<PixelCanvas width={w} height={h} label="Pet" soft draw={draw} />);
        const el = screen.getByRole<HTMLCanvasElement>('img', { name: 'Pet' });
        expect(el.width).toBe(Math.ceil(css * d - 1e-6));
        const [sx, sy] = scales.at(-1)!;
        const blit = rec.ops.filter((o) => o[0] === 'drawImage').at(-1) as [string, HTMLCanvasElement, number, number, number, number];
        const [, pic, , , dw, dh] = blit;
        expect(dw * sx!).toBeCloseTo(pic.width, 9);
        expect(dh * sy!).toBeCloseTo(pic.height, 9);
        expect(sx).toBe(sy); // one scale for both axes
        // the drawing still reaches the backing's edges: across exactly, and down to within one device px
        expect(w * sx!).toBeCloseTo(el.width, 9);
        expect(h * sy! - el.height).toBeGreaterThanOrEqual(-1e-9);
        expect(h * sy! - el.height).toBeLessThan(1);
      } finally {
        setCanvasFactory(undefined);
        clearPictures();
      }
    },
  );

  it('a game sprite drawn on a soft canvas is a picture made at the backing\'s density, blitted at its own size', () => {
    // (it replaces "pixel art drawn on a soft canvas is drawn with smoothing off": the game art's sheet is gone, and a
    // soft picture lands unscaled, so smoothing has nothing to blur)
    dpr(2);
    cssWidth = 256; // 128 wide at DPR 2: 4 backing px a canvas px
    clearPictures();
    setCanvasFactory((w, h) => ({ width: w, height: h, getContext: () => recordingCtx().ctx }) as unknown as HTMLCanvasElement);
    const blits: number[][] = [];
    (ctx as { drawImage: unknown }).drawImage = (pic: HTMLCanvasElement, _x: number, _y: number, w: number, h: number) => blits.push([pic.width, pic.height, w, h]);
    try {
      render(<PixelCanvas width={128} height={64} label="K" soft draw={(c) => drawGameSprite(c, 'berry', 0, 0, 1)} />);
      expect(blits.length).toBeGreaterThan(0);
      expect(blits.every((b) => b.join() === '64,64,16,16')).toBe(true);
    } finally {
      setCanvasFactory(undefined);
      clearPictures();
    }
  });
});

describe('PixelCanvas soft first paints', () => {
  // a clock the test moves, never back: a draw costs what it adds, and the test moves it a frame on between frames
  let clock = 0;
  const frame = (): void => {
    clock += 16;
    vi.advanceTimersByTime(16);
  };

  beforeEach(() => {
    clock += 10_000; // long after the last test's frames: whatever it spent is stale
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => setTimeout(() => cb(clock), 16) as unknown as number);
    vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id));
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockImplementation(
      (() => ({ setTransform: () => {}, clearRect: () => {}, imageSmoothingEnabled: false })) as never,
    );
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** n soft canvases, each draw costing `cost` ms; how many times each has drawn. */
  function canvases(n: number, cost: number, soft = true): number[] {
    const drawn = Array.from({ length: n }, () => 0);
    render(
      <>
        {drawn.map((_, i) => (
          <PixelCanvas key={i} soft={soft} width={16} height={16} label="" draw={() => { drawn[i]!++; clock += cost; }} />
        ))}
      </>,
    );
    return drawn;
  }

  it('share FIRST_PAINT_MS of a frame: past it the rest wait for later frames, in order, and a shown canvas draws every frame', () => {
    const drawn = canvases(7, FIRST_PAINT_MS * 0.4); // three fit a frame's budget (0, 0.4 and 0.8 of it spent before each)
    expect(drawn).toEqual([1, 1, 1, 0, 0, 0, 0]);
    frame();
    expect(drawn).toEqual([2, 2, 2, 1, 1, 1, 0]);
    frame();
    expect(drawn).toEqual([3, 3, 3, 2, 2, 2, 1]);
    frame();
    expect(drawn).toEqual([4, 4, 4, 3, 3, 3, 2]);
  });

  it('a first paint over the whole budget still draws (one a frame), later paints are never held back, and pixel canvases never wait', () => {
    const big = canvases(3, FIRST_PAINT_MS * 2);
    expect(big).toEqual([1, 0, 0]);
    frame();
    expect(big).toEqual([2, 1, 0]);
    frame();
    expect(big).toEqual([3, 2, 1]);
    cleanup();
    const pixel = canvases(3, FIRST_PAINT_MS * 2, false);
    expect(pixel).toEqual([1, 1, 1]);
  });

  it('the budget is new each animation frame: a canvas mounted a frame later, with none held, paints at once', () => {
    expect(canvases(2, FIRST_PAINT_MS)).toEqual([1, 0]);
    cleanup();
    frame();
    expect(canvases(1, 1)).toEqual([1]);
  });

  it('a spent budget no animation frame renews (frames stopped) is renewed after FIRST_PAINT_STALE_MS of the clock', () => {
    vi.stubGlobal('requestAnimationFrame', () => 0); // frames never come
    expect(canvases(2, FIRST_PAINT_MS)).toEqual([1, 0]);
    clock += FIRST_PAINT_STALE_MS - FIRST_PAINT_MS - 1;
    expect(canvases(1, 1)).toEqual([0]);
    clock += 1;
    expect(canvases(1, 1)).toEqual([1]);
  });
});
