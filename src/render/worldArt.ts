import type { SeasonKey } from '../data';
import { drawSoftThing } from './soft/softThings';

// The walkable world's art, as the older callers name it. Since soft art (phase 1) the things are drawn by
// soft/softThings.ts and the ground by soft/softGround.ts; nothing here loads a sheet. drawThing keeps its 64 px cell so
// callers that place things by cell (the v0.20.0 and v0.21.0 marketing pages) still work.

/** The tile names the maps' legends use (world/area.ts, world/yard.ts); the v0.21.0 marketing page names them too. */
export type TileArt = 'grass' | 'tuft' | 'flowers' | 'path' | 'bank' | 'bank-edge' | 'fence-h' | 'fence-v' | 'water' | 'water-edge' | 'gate';

/** A thing by its old name: house-l and house-r were the two halves of the house; the rest are soft things of that name. */
export type ThingArt =
  | 'house-l' | 'house-r' | 'tree' | 'bush' | 'nest' | 'board'
  | 'bed-empty' | 'bed-dry' | 'bed-growing' | 'bed-ripe' | 'bush-bare' | 'pot' | 'toybox' | 'bobber' | 'ball'
  | 'stall' | 'fruit-tree' | 'fruit-tree-bare' | 'decor-spot' | 'alert';

/** A thing's old cell side, in world px. */
const CELL = 64;

/** Nothing to load any more: resolves at once. */
export async function preloadWorldArt(): Promise<void> {}

/** Draws nothing: the ground is one soft picture now (drawGround). Kept for the older marketing pages that call it. */
export function drawTile(_ctx: CanvasRenderingContext2D, _art: TileArt, _x: number, _y: number, _season?: SeasonKey): void {}

/**
 * Draws a thing in its old 64 px cell with top-left (x, y): the soft thing with its feet-centre on the cell's bottom
 * centre. house-l draws the whole house centred on its cell's right edge (where the two halves met); house-r draws nothing.
 */
export function drawThing(ctx: CanvasRenderingContext2D, art: ThingArt, x: number, y: number): void {
  if (art === 'house-r') return;
  if (art === 'house-l') {
    drawSoftThing(ctx, 'house', x + CELL, y + CELL);
    return;
  }
  drawSoftThing(ctx, art, x + CELL / 2, y + CELL);
}
