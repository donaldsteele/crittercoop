import { DECOR, PALETTE, YARD_SLOTS } from '../data';
import type { DecorPlacement } from '../data';

// Art data, not content: retunable, not frozen, never in a save. Spot indexes and kinds are frozen in data/decor.ts.
//
// The coop yard's decorations: one 24 px cell per DECOR row in public/sprites/decor.png (art/sprites/decor.txt), drawn
// with the piece's feet on the bottom edge: 12 blocks square on the ground, 18 on the hilltop (1.5x, so it reads above
// the pets' heads). `DECOR_SLOTS` says where each of the ten yard spots is.

/** A decor cell's side in art px. */
export const DECOR_CELL = 24;
const SHEET_URL = '/sprites/decor.png';
let sheet: HTMLImageElement | undefined;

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

/**
 * Loads the decor sheet. Never rejects: a sheet that fails to load just draws no decorations. Uses decode(), which
 * settles on load or error; where an image has no decode() (jsdom in tests) the sheet counts as failed.
 */
export async function preloadDecorArt(url = SHEET_URL): Promise<void> {
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    sheet = img;
  } catch {
    // no sheet, no decorations
  }
}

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

/** The spot indexes nearest first (greater feet first; a tie keeps index order): the order edit-mode taps check them in. */
export function editOrder(w: number, groundY: number, p: number): number[] {
  return DECOR_SLOTS.map((_, i) => i).sort((a, b) => slotFeet(b, w, groundY, p).feet - slotFeet(a, w, groundY, p).feet);
}

/**
 * Draws piece `decorId`'s cell with its top-left at (x, y), `size` px square (12p by default). An unknown id, or no
 * sheet yet, draws nothing.
 */
export function drawDecor(ctx: CanvasRenderingContext2D, decorId: number, x: number, y: number, p: number, size = 12 * p): void {
  const i = DECOR.findIndex((d) => d.id === decorId);
  if (!sheet || i < 0) return;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(sheet, i * DECOR_CELL, 0, DECOR_CELL, DECOR_CELL, x, y, size, size);
}

/** Draws the pieces on the hilltop spots (kind `back`). Nothing for undefined or an empty list. */
export function drawBackDecor(
  ctx: CanvasRenderingContext2D, placements: readonly DecorPlacement[] | undefined, w: number, groundY: number, p: number,
): void {
  if (!placements) return;
  for (const pl of placements) {
    if (YARD_SLOTS[pl.slot] !== 'back') continue;
    const box = slotBox(pl.slot, w, groundY, p);
    drawDecor(ctx, pl.decorId, box.x, box.y, p, box.w);
  }
}

/**
 * The ground pieces (spots 2 to 9), each with its feet y and a draw function, in placement order; given a `row`, only
 * spots 2 to 5 (`back`) or 6 to 9 (`front`).
 */
export function groundDecor(
  placements: readonly DecorPlacement[] | undefined, w: number, groundY: number, p: number, row?: 'back' | 'front',
): { feet: number; draw: (ctx: CanvasRenderingContext2D) => void }[] {
  const [first, last] = row === 'back' ? [2, 5] : row === 'front' ? [6, 9] : [2, 9];
  return (placements ?? []).filter((pl) => pl.slot >= first && pl.slot <= last).map((pl) => {
    const box = slotBox(pl.slot, w, groundY, p);
    return { feet: slotFeet(pl.slot, w, groundY, p).feet, draw: (ctx) => drawDecor(ctx, pl.decorId, box.x, box.y, p) };
  });
}

/** Outlines every spot's box in half-block frost corners, and the `selected` one in gold. */
export function drawSlotMarks(ctx: CanvasRenderingContext2D, w: number, groundY: number, p: number, selected: number | undefined): void {
  const t = p / 2;
  const arm = 2 * p;
  const corners = (box: { x: number; y: number; w: number; h: number }): void => {
    const r = box.x + box.w, b = box.y + box.h;
    ctx.fillRect(box.x, box.y, arm, t); ctx.fillRect(box.x, box.y, t, arm);
    ctx.fillRect(r - arm, box.y, arm, t); ctx.fillRect(r - t, box.y, t, arm);
    ctx.fillRect(box.x, b - t, arm, t); ctx.fillRect(box.x, b - arm, t, arm);
    ctx.fillRect(r - arm, b - t, arm, t); ctx.fillRect(r - t, b - arm, t, arm);
  };
  ctx.fillStyle = PALETTE[15]!;
  DECOR_SLOTS.forEach((_, i) => { if (i !== selected) corners(slotBox(i, w, groundY, p)); });
  if (selected !== undefined && selected >= 0 && selected < DECOR_SLOTS.length) {
    ctx.fillStyle = PALETTE[7]!;
    corners(slotBox(selected, w, groundY, p));
  }
}
