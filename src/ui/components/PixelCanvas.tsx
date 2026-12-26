import type { CSSProperties } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { recordCanvas } from '../../platform/diagnostics';
import { FALLBACK_DENSITY, setCanvasDensity } from '../../render/soft/softCache';
import { softDensity } from '../../render/soft/softKit';
import { useSoftDensity } from '../hooks/useSoftDensity';
import { mayPaintFirst, spendFirstPaint } from './firstPaint';

/**
 * Backing pixels per canvas pixel of a canvas given no density, and of a soft canvas before it is laid out. Callers
 * draw in canvas pixels (width × height); the backing store is this many times larger.
 */
export const CANVAS_DENSITY = FALLBACK_DENSITY;

/** The widest backing store (device px) a soft canvas is given, so a huge canvas cannot exhaust memory. */
export const SOFT_BACKING_MAX = 2048;

/**
 * Backing px per canvas px for a soft canvas `width` units wide laid out `cssWidth` CSS px wide: the laid-out scale times
 * the screen's soft density, capped so the backing is at most SOFT_BACKING_MAX wide. CANVAS_DENSITY while not laid out.
 */
export function softBackingScale(width: number, cssWidth: number, dpr: number = softDensity()): number {
  if (!(cssWidth > 0) || !(width > 0)) return CANVAS_DENSITY;
  return Math.min((cssWidth / width) * dpr, SOFT_BACKING_MAX / width);
}

/**
 * A soft canvas's backing store at k backing px per unit: whole px across (the width rounded up), and one scale for both
 * axes, that width ÷ the units across, so a picture made at that scale lands 1:1 on either axis (Constraint 6). The
 * height is the units down at that scale, rounded down: the drawing reaches the bottom edge (at most one device px of
 * it past the edge, clipped), never leaving a part-covered row there.
 */
export function softBacking(width: number, height: number, k: number): { w: number; h: number } {
  const w = Math.max(1, Math.ceil(width * k - 1e-6));
  return { w, h: Math.max(1, Math.floor((height * w) / width + 1e-6)) };
}

/** A canvas's laid-out content width in CSS px: its client width less its padding (a framed icon's), where its pixels show. */
function contentWidth(canvas: HTMLCanvasElement): number {
  const w = canvas.clientWidth;
  if (!(w > 0)) return w;
  const s = getComputedStyle(canvas);
  return w - (parseFloat(s.paddingLeft) || 0) - (parseFloat(s.paddingRight) || 0);
}

interface Props {
  /** Size in canvas pixels (the backing store is `density` times larger); CSS scales it to fit. Drawn smooth. */
  width: number;
  height: number;
  /** Backing pixels per canvas pixel. Default CANVAS_DENSITY. Pointer points stay in canvas pixels whatever it is. */
  density?: number;
  /**
   * A canvas at screen sharpness: the backing store is measured from the laid-out CSS width (`width × k` by
   * `height × k`, k = CSS width ÷ width × the soft density, re-measured on resize; CANVAS_DENSITY while the width is
   * unknown), and its first paint waits its turn in the frame's budget. Drawing units stay width × height; `density`
   * is ignored.
   */
  soft?: boolean;
  /** The canvas's accessible name. An empty label makes it decorative: hidden from assistive tech, with no role. */
  label: string;
  class?: string;
  /** Inline CSS (a still's laid-out size and margins, StillCanvas). */
  style?: CSSProperties;
  /** Called every animation frame on a cleared canvas. */
  draw: (ctx: CanvasRenderingContext2D) => void;
  /**
   * Asked before each frame, with the canvas's context (its transform already set, as draw gets it). While it answers
   * false the canvas keeps its last frame (no clear, no draw) and it is asked again the next animation frame: room for
   * work the frame needs first, done a little at a time (a picture painted in slices). Absent: every frame draws.
   */
  ready?: (ctx: CanvasRenderingContext2D) => boolean;
  /** Called on a click or tap with the point in canvas pixels. */
  onTap?: (x: number, y: number) => void;
  /** Pointer down, move (while down) and up, with the point in canvas pixels. The canvas captures the pointer. */
  onPointer?: (kind: 'down' | 'move' | 'up', x: number, y: number) => void;
  /**
   * The most frames a second. When set, a frame draws only once at least 1000 / maxFps ms have passed, and the loop
   * stops while the page is hidden. Absent draws every animation frame, as before.
   */
  maxFps?: number;
  tabIndex?: number;
  onKeyDown?: (e: KeyboardEvent) => void;
}

/** True when the user asked for less motion. Safe where matchMedia is missing (tests). */
export function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function PixelCanvas({ width, height, density = CANVAS_DENSITY, soft = false, label, class: cls, style, draw, ready, onTap, onPointer, maxFps, tabIndex, onKeyDown }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  // the soft density, kept current when the device pixel ratio changes with the CSS size unchanged
  const dpr = useSoftDensity(soft);
  // soft: the scale the backing store is measured at (undefined until laid out)
  const [k, setK] = useState<number | undefined>(undefined);
  const backing = soft ? softBacking(width, height, k ?? CANVAS_DENSITY) : undefined;
  const backW = backing ? backing.w : Math.round(width * density), backH = backing ? backing.h : Math.round(height * density);
  const drawRef = useRef(draw);
  drawRef.current = draw;
  const readyRef = useRef(ready);
  readyRef.current = ready;
  // soft: drawn at least once. Until then its first paint waits its turn in the frame's budget (firstPaint.ts).
  const shown = useRef(false);

  // Measure the laid-out width before the browser paints, and again whenever it changes. A new backing size clears the
  // canvas, so the draw effect below (a layout effect too) repaints it before that paint.
  useLayoutEffect(() => {
    const canvas = ref.current;
    if (!soft || !canvas) return;
    const measure = (): void => {
      const next = softBackingScale(width, contentWidth(canvas), dpr);
      setK((was) => (was !== undefined && softBacking(width, height, was).w === softBacking(width, height, next).w ? was : next));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(measure);
    watch.observe(canvas);
    return () => watch.disconnect();
  }, [soft, width, height, dpr]);

  useLayoutEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    // For the freeze report: the browser dropped (or gave back) this canvas's graphics memory. Logged by class, since
    // the label holds pet names.
    const lost = (): void => recordCanvas('contextlost', canvas.className);
    const restored = (): void => recordCanvas('contextrestored', canvas.className);
    canvas.addEventListener('contextlost', lost);
    canvas.addEventListener('contextrestored', restored);
    // Soft and laid out: the first draw is already at the measured backing, not the fallback one.
    let bw = backW, bh = backH;
    if (soft && canvas.clientWidth > 0) {
      ({ w: bw, h: bh } = softBacking(width, height, softBackingScale(width, contentWidth(canvas), dpr)));
      if (canvas.width !== bw) canvas.width = bw;
      if (canvas.height !== bh) canvas.height = bh;
    }
    // device px per unit, on both axes
    const scale = soft ? bw / width : density;
    setCanvasDensity(ctx, scale);
    let frame = 0;
    /**
     * Draws a frame, unless the canvas is not ready for one, or (soft, never drawn) this frame's first paints have had
     * their time: then false, and the last frame (or the blank canvas) stays.
     */
    const paint = (): boolean => {
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      if (readyRef.current && !readyRef.current(ctx)) return false;
      const first = soft && !shown.current;
      if (first && !mayPaintFirst()) return false;
      const from = first ? performance.now() : 0;
      ctx.imageSmoothingEnabled = true;
      ctx.clearRect(0, 0, width, height);
      drawRef.current(ctx);
      if (first) {
        shown.current = true;
        spendFirstPaint(performance.now() - from);
      }
      return true;
    };
    if (maxFps === undefined) {
      const loop = (): void => {
        paint();
        frame = requestAnimationFrame(loop);
      };
      loop();
      return () => {
        cancelAnimationFrame(frame);
        canvas.removeEventListener('contextlost', lost);
        canvas.removeEventListener('contextrestored', restored);
      };
    }
    // Capped: a frame is due once a whole interval has passed. The slack carries over, so a frame that comes a little
    // early is drawn on the next one without the rate dropping. A frame that was not ready stays due.
    const interval = 1000 / maxFps;
    let last = -Infinity;
    let running = false;
    const capped = (): void => {
      const at = performance.now();
      const elapsed = at - last;
      if (elapsed >= interval && paint()) last = elapsed < 2 * interval ? at - (elapsed % interval) : at;
      frame = requestAnimationFrame(capped);
    };
    const start = (): void => {
      if (running) return;
      running = true;
      last = -Infinity;
      capped();
    };
    const stop = (): void => {
      running = false;
      cancelAnimationFrame(frame);
    };
    const visibility = (): void => (document.hidden ? stop() : start());
    document.addEventListener('visibilitychange', visibility);
    if (!document.hidden) start();
    return () => {
      stop();
      document.removeEventListener('visibilitychange', visibility);
      canvas.removeEventListener('contextlost', lost);
      canvas.removeEventListener('contextrestored', restored);
    };
  }, [width, height, maxFps, backW, backH, density, soft, dpr]);

  /**
   * The event's point in canvas pixels, or null while the canvas has no size. Measured inside the border (a game
   * canvas has a 4 px frame), so the drawn pixels and the pointer line up.
   */
  const point = (e: MouseEvent): [number, number] | null => {
    const el = e.currentTarget as HTMLCanvasElement;
    if (el.clientWidth === 0 || el.clientHeight === 0) return null;
    const rect = el.getBoundingClientRect();
    const x = e.clientX - rect.left - el.clientLeft;
    const y = e.clientY - rect.top - el.clientTop;
    return [(x * width) / el.clientWidth, (y * height) / el.clientHeight];
  };

  const tap = onTap
    ? (e: MouseEvent): void => {
        const at = point(e);
        if (at) onTap(...at);
      }
    : undefined;

  const pointer = (kind: 'down' | 'move' | 'up') =>
    onPointer
      ? (e: PointerEvent): void => {
          const el = e.currentTarget as HTMLCanvasElement;
          if (kind === 'down') {
            if (e.button !== 0) return; // only the primary button (or a touch or pen contact) drags
            el.setPointerCapture?.(e.pointerId);
          }
          else if (kind === 'move' && !el.hasPointerCapture?.(e.pointerId)) return; // a hover, not a drag
          const at = point(e);
          if (at) onPointer(kind, ...at);
          else if (kind === 'up') onPointer('up', 0, 0); // a lift always ends the drag
        }
      : undefined;

  return (
    <canvas
      ref={ref}
      width={backW}
      height={backH}
      role={label ? 'img' : undefined}
      aria-label={label || undefined}
      aria-hidden={label ? undefined : 'true'}
      class={`pixel-canvas soft-canvas${cls ? ` ${cls}` : ''}`}
      style={style}
      tabIndex={tabIndex}
      onKeyDown={onKeyDown}
      onClick={tap}
      onPointerDown={pointer('down')}
      onPointerMove={pointer('move')}
      onPointerUp={pointer('up')}
      onPointerCancel={pointer('up')}
    />
  );
}
