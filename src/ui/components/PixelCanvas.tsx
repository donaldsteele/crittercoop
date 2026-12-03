import { useEffect, useRef } from 'preact/hooks';

interface Props {
  /** Size in canvas pixels; CSS scales it up with crisp pixels. */
  width: number;
  height: number;
  label: string;
  class?: string;
  /** Called every animation frame on a cleared canvas. */
  draw: (ctx: CanvasRenderingContext2D) => void;
}

export function PixelCanvas({ width, height, label, class: cls, draw }: Props) {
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

  return <canvas ref={ref} width={width} height={height} role="img" aria-label={label} class={`pixel-canvas${cls ? ` ${cls}` : ''}`} />;
}
