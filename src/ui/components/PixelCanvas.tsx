import { useEffect, useRef } from 'preact/hooks';
import { recordCanvas } from '../../platform/diagnostics';
import { ART_SCALE } from '../../render/sprites';

/**
 * Backing pixels per canvas pixel. Callers draw in canvas pixels (width × height) as before; the backing store is
 * ART_SCALE times larger, so the 2× sprite art keeps its detail at any draw scale, even 1.
 */
export const CANVAS_DENSITY = ART_SCALE;

interface Props {
  /** Size in canvas pixels (the backing store is CANVAS_DENSITY times larger); CSS scales it up with crisp pixels. */
  width: number;
  height: number;
  /** The canvas's accessible name. An empty label makes it decorative: hidden from assistive tech, with no role. */
  label: string;
  class?: string;
  /** Called every animation frame on a cleared canvas. */
  draw: (ctx: CanvasRenderingContext2D) => void;
  /** Called on a click or tap with the point in canvas pixels. */
  onTap?: (x: number, y: number) => void;
  /** Pointer down, move (while down) and up, with the point in canvas pixels. The canvas captures the pointer. */
  onPointer?: (kind: 'down' | 'move' | 'up', x: number, y: number) => void;
}

/** True when the user asked for less motion. Safe where matchMedia is missing (tests). */
export function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function PixelCanvas({ width, height, label, class: cls, draw, onTap, onPointer }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawRef = useRef(draw);
  drawRef.current = draw;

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
    const loop = (): void => {
      ctx.setTransform(CANVAS_DENSITY, 0, 0, CANVAS_DENSITY, 0, 0);
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, width, height);
      drawRef.current(ctx);
      frame = requestAnimationFrame(loop);
    };
    loop();
    return () => {
      cancelAnimationFrame(frame);
      canvas.removeEventListener('contextlost', lost);
      canvas.removeEventListener('contextrestored', restored);
    };
  }, [width, height]);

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
      width={width * CANVAS_DENSITY}
      height={height * CANVAS_DENSITY}
      role={label ? 'img' : undefined}
      aria-label={label || undefined}
      aria-hidden={label ? undefined : 'true'}
      class={`pixel-canvas${cls ? ` ${cls}` : ''}`}
      onClick={tap}
      onPointerDown={pointer('down')}
      onPointerMove={pointer('move')}
      onPointerUp={pointer('up')}
      onPointerCancel={pointer('up')}
    />
  );
}
