import { useEffect, useRef } from 'preact/hooks';

interface Props {
  /** Size in canvas pixels; CSS scales it up with crisp pixels. */
  width: number;
  height: number;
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
    const ctx = ref.current?.getContext('2d');
    if (!ctx) return;
    let frame = 0;
    const loop = (): void => {
      ctx.clearRect(0, 0, width, height);
      drawRef.current(ctx);
      frame = requestAnimationFrame(loop);
    };
    loop();
    return () => cancelAnimationFrame(frame);
  }, [width, height]);

  /** The event's point in canvas pixels, or null while the canvas has no size. */
  const point = (e: MouseEvent): [number, number] | null => {
    const rect = (e.currentTarget as HTMLCanvasElement).getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    return [((e.clientX - rect.left) * width) / rect.width, ((e.clientY - rect.top) * height) / rect.height];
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
          if (kind === 'down') el.setPointerCapture?.(e.pointerId);
          else if (kind === 'move' && !el.hasPointerCapture?.(e.pointerId)) return; // a hover, not a drag
          const at = point(e);
          if (at) onPointer(kind, ...at);
          else if (kind === 'up') onPointer('up', 0, 0); // a lift always ends the drag
        }
      : undefined;

  return (
    <canvas
      ref={ref}
      width={width}
      height={height}
      role="img"
      aria-label={label}
      class={`pixel-canvas${cls ? ` ${cls}` : ''}`}
      onClick={tap}
      onPointerDown={pointer('down')}
      onPointerMove={pointer('move')}
      onPointerUp={pointer('up')}
      onPointerCancel={pointer('up')}
    />
  );
}
