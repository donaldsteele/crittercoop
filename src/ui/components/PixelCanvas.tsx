import { useEffect, useRef } from 'preact/hooks';
import { recordCanvas } from '../../platform/diagnostics';
import { ART_SCALE } from '../../render/sprites';

/**
 * Backing pixels per canvas pixel. Callers draw in canvas pixels (width × height) as before; the backing store is
 * ART_SCALE times larger, so the 2× sprite art keeps its detail at any draw scale, even 1.
 */
export const CANVAS_DENSITY = ART_SCALE;

interface Props {
  /** Size in canvas pixels (the backing store is `density` times larger); CSS scales it to fit, crisp unless `smooth`. */
  width: number;
  height: number;
  /** Backing pixels per canvas pixel. Default CANVAS_DENSITY. Pointer points stay in canvas pixels whatever it is. */
  density?: number;
  /** A soft-art canvas: smoothed drawing (class soft-canvas) instead of crisp pixels. Default false. */
  smooth?: boolean;
  /** The canvas's accessible name. An empty label makes it decorative: hidden from assistive tech, with no role. */
  label: string;
  class?: string;
  /** Called every animation frame on a cleared canvas. */
  draw: (ctx: CanvasRenderingContext2D) => void;
  /**
   * Asked before each frame. While it answers false the canvas keeps its last frame (no clear, no draw) and it is
   * asked again the next animation frame: room for work the frame needs first, done a little at a time (a picture
   * painted in slices). Absent: every frame draws.
   */
  ready?: () => boolean;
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

export function PixelCanvas({ width, height, density = CANVAS_DENSITY, smooth = false, label, class: cls, draw, ready, onTap, onPointer, maxFps, tabIndex, onKeyDown }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawRef = useRef(draw);
  drawRef.current = draw;
  const readyRef = useRef(ready);
  readyRef.current = ready;

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    // For the freeze report: the browser dropped (or gave back) this canvas's graphics memory. Logged by class, since
    // the label holds pet names.
    const lost = (): void => recordCanvas('contextlost', canvas.className);
    const restored = (): void => recordCanvas('contextrestored', canvas.className);
    canvas.addEventListener('contextlost', lost);
    canvas.addEventListener('contextrestored', restored);
    let frame = 0;
    /** Draws a frame, unless the canvas is not ready for one (then false: the last frame stays). */
    const paint = (): boolean => {
      if (readyRef.current && !readyRef.current()) return false;
      ctx.setTransform(density, 0, 0, density, 0, 0);
      ctx.imageSmoothingEnabled = smooth;
      ctx.clearRect(0, 0, width, height);
      drawRef.current(ctx);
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
  }, [width, height, maxFps, density, smooth]);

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
      width={Math.round(width * density)}
      height={Math.round(height * density)}
      role={label ? 'img' : undefined}
      aria-label={label || undefined}
      aria-hidden={label ? undefined : 'true'}
      class={`pixel-canvas${smooth ? ' soft-canvas' : ''}${cls ? ` ${cls}` : ''}`}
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
