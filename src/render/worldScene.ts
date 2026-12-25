import type { Egg } from '../core/types';
import { YARD_SLOTS, type DecorPlacement, type SeasonKey } from '../data';
import { TILE, WORLD_P, type Pt, type View } from '../world/grid';
import { YARD_DECOR_TILES, YARD_LEGEND, YARD_ROWS, type WorldThing } from '../world/yard';
import { drawDecor } from './decorArt';
import { drawEgg } from './petRenderer';
import { drawThing, drawTile } from './worldArt';

/** Something drawn in the world, in feet order. */
export interface WorldSprite { feet: number; draw: (ctx: CanvasRenderingContext2D) => void }

/** A thing cell's side in canvas px. */
const CELL = 64;
/** How many eggs fit in the nest. */
const NEST_EGGS = 4;
const EGG_BASE = 2;

/**
 * Draws the tiles that meet the view, with the camera's top-left at `cam`: the yard's own, and the season's grass
 * beyond the fence wherever the view reaches past the map, so no blank band ever shows.
 */
export function drawYardTiles(ctx: CanvasRenderingContext2D, cam: Pt, view: View, season?: SeasonKey): void {
  const rows = YARD_ROWS.length;
  const cols = YARD_ROWS[0]!.length;
  const tx0 = Math.floor(cam.x / TILE);
  const ty0 = Math.floor(cam.y / TILE);
  const tx1 = Math.ceil((cam.x + view.w) / TILE) - 1;
  const ty1 = Math.ceil((cam.y + view.h) / TILE) - 1;
  for (let ty = ty0; ty <= ty1; ty++) {
    for (let tx = tx0; tx <= tx1; tx++) {
      const inside = tx >= 0 && ty >= 0 && tx < cols && ty < rows;
      const art = inside ? YARD_LEGEND[YARD_ROWS[ty]![tx]!]!.art : 'grass';
      drawTile(ctx, art, tx * TILE - cam.x, ty * TILE - cam.y, season);
    }
  }
}

/** One sprite per thing, its art's bottom centre on its footprint's; the nest holds up to 4 incubating eggs. */
export function thingSprites(things: readonly WorldThing[], cam: Pt, eggs: readonly Egg[], tMs: number): WorldSprite[] {
  return things.map((t) => {
    const feet = (t.ty + t.h) * TILE;
    const cx = (t.tx + t.w / 2) * TILE - cam.x;
    const top = feet - CELL - cam.y;
    const draw = (ctx: CanvasRenderingContext2D): void => {
      if (t.kind === 'house') {
        drawThing(ctx, 'house-l', cx - CELL, top);
        drawThing(ctx, 'house-r', cx, top);
        return;
      }
      drawThing(ctx, t.kind, cx - CELL / 2, top);
      if (t.kind !== 'nest') return;
      const inNest = eggs.filter((e) => e.incubating).slice(0, NEST_EGGS);
      // 32 px eggs, 10 px apart, sitting in the bowl
      inNest.forEach((egg, i) => {
        const dx = (i - (inNest.length - 1) / 2) * 10;
        drawEgg(ctx, egg, Math.round(cx - 16 + dx), feet - cam.y - 44, EGG_BASE, tMs);
      });
    };
    return { feet, draw };
  });
}

/** One sprite per placed decor piece, its bottom centre on the bottom centre of its slot's tile. */
export function decorSprites(placements: readonly DecorPlacement[] | undefined, cam: Pt): WorldSprite[] {
  if (!placements) return [];
  return placements.flatMap((pl) => {
    const tile = YARD_DECOR_TILES[pl.slot];
    if (!tile) return [];
    const size = (YARD_SLOTS[pl.slot] === 'back' ? 18 : 12) * WORLD_P;
    const feet = (tile.ty + 1) * TILE;
    const x = tile.tx * TILE + TILE / 2 - size / 2 - cam.x;
    const y = feet - size - cam.y;
    return [{ feet, draw: (ctx: CanvasRenderingContext2D) => drawDecor(ctx, pl.decorId, x, y, WORLD_P, size) }];
  });
}

/** One world frame: the tiles, then every sprite by feet y (a tie keeps list order). */
export function drawWorldFrame(ctx: CanvasRenderingContext2D, cam: Pt, view: View, season: SeasonKey | undefined, sprites: readonly WorldSprite[]): void {
  drawYardTiles(ctx, cam, view, season);
  for (const s of [...sprites].sort((a, b) => a.feet - b.feet)) s.draw(ctx);
}
