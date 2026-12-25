import { YARD_SLOTS } from '../data';
import type { DecorPlacement } from '../data';
import { drawSoftDecor } from './soft/softDecor';
import { softDensity } from './soft/softKit';

// Art data, not content: retunable, not frozen, never in a save. Spot indexes and kinds are frozen in data/decor.ts.
//
// The coop yard's decorations, drawn in the soft style since soft art phase 1 (render/soft/softDecor.ts): one drawing
// per DECOR row, with the piece's feet on the bottom edge of its square: 12 blocks square on the ground, 18 on the
// hilltop (1.5x, so it reads above the pets' heads). `DECOR_SLOTS` says where each of the ten yard spots is.

/** A decor cell's side in art px (the old pixel cell's; the gallery lays its decor sheet out by it). */
export const DECOR_CELL = 24;

/** A decor icon's side in canvas px: a piece drawn at p 1. `.decor-icon` shows it at 24 CSS px. */
export const DECOR_ICON = 12;

/**
 * A decor icon canvas's backing px per canvas px: 24 CSS px for its DECOR_ICON canvas px, times the screen's soft
 * density, so the piece's picture is shown 1:1 and never upscaled by the browser.
 */
export function decorIconDensity(): number {
  return (24 / DECOR_ICON) * softDensity();
}

/** Where a yard spot is: its x centre as a fraction of the canvas width, and its feet in blocks from the ground line. */
export interface DecorSlotPos { fx: number; dy: number }

/**
 * One per YARD_SLOTS index. Two on the hilltop, where the ridge is tall (it hides their foot). Spots 2 to 5 stand on
 * the lane seams of a full coop, each just in front of the farther pet (feet 168, 176, 184, 192 on the Scene); spots
 * 6 to 9 stand in front of every pet (feet 196). Ground pieces are drawn with the pets by feet y.
 */
export const DECOR_SLOTS: readonly DecorSlotPos[] = [
  { fx: 4.5 / 12, dy: -2.5 }, { fx: 10.5 / 12, dy: -2.5 },
  { fx: 3 / 12, dy: 3 }, { fx: 6 / 12, dy: 5 }, { fx: 9 / 12, dy: 7 }, { fx: 11 / 12, dy: 9 },
  { fx: 1 / 12, dy: 10 }, { fx: 4.5 / 12, dy: 10 }, { fx: 7.5 / 12, dy: 10 }, { fx: 10 / 12, dy: 10 },
];

/** The decor is drawn, not loaded: resolves at once. Kept for the callers that wait on it. */
export async function preloadDecorArt(): Promise<void> {}

/** A spot's x centre and feet y on a `w`-wide canvas with ground line `groundY` and `p` px blocks. */
export function slotFeet(slot: number, w: number, groundY: number, p: number): { x: number; feet: number } {
  const pos = DECOR_SLOTS[slot] ?? DECOR_SLOTS[0]!;
  return { x: Math.round(pos.fx * w), feet: groundY + Math.round(pos.dy * p) };
}

/** A spot's side in px: 18p on the hilltop (kind `back`), 12p on the ground. */
export function slotSize(slot: number, p: number): number {
  return (YARD_SLOTS[slot] === 'back' ? 18 : 12) * p;
}

/** A spot's box: its side (slotSize) centred on its x, rising from its feet (a piece's cell, and the edit-mode tap target). */
export function slotBox(slot: number, w: number, groundY: number, p: number): { x: number; y: number; w: number; h: number } {
  const { x, feet } = slotFeet(slot, w, groundY, p);
  const size = slotSize(slot, p);
  return { x: x - size / 2, y: feet - size, w: size, h: size };
}

/**
 * Draws piece `decorId` filling a `size` px square (12p by default) with its top-left at (x, y), its base on the
 * square's bottom edge. An id not in DECOR draws nothing. `density` is the canvas's backing px per canvas px: the
 * world's soft density by default; a canvas of its own density (an icon, the side-on Scene, a postcard, the gallery)
 * passes it, so the piece's cached picture is painted at the size it is drawn.
 */
export function drawDecor(
  ctx: CanvasRenderingContext2D, decorId: number, x: number, y: number, p: number, size = 12 * p, density: number = softDensity(),
): void {
  drawSoftDecor(ctx, decorId, x, y, size, density);
}

/**
 * Draws the pieces on the hilltop spots (kind `back`). Nothing for undefined or an empty list. `density` is the
 * canvas's backing px per canvas px (drawDecor's).
 */
export function drawBackDecor(
  ctx: CanvasRenderingContext2D, placements: readonly DecorPlacement[] | undefined, w: number, groundY: number, p: number,
  density: number = softDensity(),
): void {
  if (!placements) return;
  for (const pl of placements) {
    if (YARD_SLOTS[pl.slot] !== 'back') continue;
    const box = slotBox(pl.slot, w, groundY, p);
    drawDecor(ctx, pl.decorId, box.x, box.y, p, box.w, density);
  }
}

/**
 * The ground pieces (spots 2 to 9), each with its feet y and a draw function, in placement order; given a `row`, only
 * spots 2 to 5 (`back`) or 6 to 9 (`front`). `density` is the canvas's backing px per canvas px (drawDecor's).
 */
export function groundDecor(
  placements: readonly DecorPlacement[] | undefined, w: number, groundY: number, p: number, row?: 'back' | 'front',
  density: number = softDensity(),
): { feet: number; draw: (ctx: CanvasRenderingContext2D) => void }[] {
  const [first, last] = row === 'back' ? [2, 5] : row === 'front' ? [6, 9] : [2, 9];
  return (placements ?? []).filter((pl) => pl.slot >= first && pl.slot <= last).map((pl) => {
    const box = slotBox(pl.slot, w, groundY, p);
    return { feet: slotFeet(pl.slot, w, groundY, p).feet, draw: (ctx) => drawDecor(ctx, pl.decorId, box.x, box.y, p, 12 * p, density) };
  });
}
