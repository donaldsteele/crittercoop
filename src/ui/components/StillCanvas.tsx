import { stillCanvas } from '../layout';
import { PixelCanvas } from './PixelCanvas';

interface Props {
  /** The still's box, in canvas px (square), and the most canvas px per art px it is drawn at: the room is made of these. */
  box: number;
  px: number;
  /** CSS px per canvas px: the box is laid out box × css CSS px square. */
  css: number;
  label: string;
  class?: string;
  /** Draws the still with its box's top left at (x, y). */
  draw: (ctx: CanvasRenderingContext2D, x: number, y: number) => void;
}

/**
 * A soft still on a canvas with room round its box for the art's reach (stillCanvas), so no ear, tail, wing or flame
 * is cut at the canvas edge. The box is laid out where a box-sized canvas would be, at the same size: the room hangs
 * over its top and sides (negative margins), so the page lays out as it did.
 */
export function StillCanvas({ box, px, css, label, class: cls, draw }: Props) {
  const f = stillCanvas(box, px);
  const room = f.x * css;
  const style = { width: `${f.w * css}px`, height: `${f.h * css}px`, margin: `${-room}px ${-room}px 0` };
  return <PixelCanvas soft width={f.w} height={f.h} label={label} class={cls} style={style} draw={(ctx) => draw(ctx, f.x, f.y)} />;
}
