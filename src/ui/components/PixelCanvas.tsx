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
}

/** True when the user asked for less motion. Safe where matchMedia is missing (tests). */
export function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function PixelCanvas({ width, height, label, class: cls, draw, onTap }: Props) {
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

  const tap = onTap
    ? (e: MouseEvent): void => {
        const rect = (e.currentTarget as HTMLCanvasElement).getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) return;
        onTap(((e.clientX - rect.left) * width) / rect.width, ((e.clientY - rect.top) * height) / rect.height);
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
    />
  );
}
