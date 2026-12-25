import type { Egg } from '../core/types';
import type { BedState } from '../core/worldGather';
import { YARD_SLOTS, type DecorPlacement, type SeasonKey } from '../data';
import { TILE, WORLD_P, type Pt, type View } from '../world/grid';
import { AREAS, type Area } from '../world/area';
import { YARD_DECOR_TILES, type WorldThing } from '../world/yard';
import { drawDecor } from './decorArt';
import { drawEgg } from './petRenderer';
import { drawThing, drawTile, type ThingArt } from './worldArt';

/** Something drawn in the world, in feet order. */
export interface WorldSprite { feet: number; draw: (ctx: CanvasRenderingContext2D) => void }

/** A thing cell's side in canvas px. */
const CELL = 64;
/** How many eggs fit in the nest. */
const NEST_EGGS = 4;
const EGG_BASE = 2;

/**
 * Draws the tiles that meet the view, with the camera's top-left at `cam`: the area's own (the Yard's by default), and
 * the season's grass beyond the fence wherever the view reaches past the map, so no blank band ever shows.
 */
export function drawYardTiles(ctx: CanvasRenderingContext2D, cam: Pt, view: View, season?: SeasonKey, area: Area = AREAS.yard): void {
  const rows = area.rows.length;
  const cols = area.rows[0]!.length;
  const tx0 = Math.floor(cam.x / TILE);
  const ty0 = Math.floor(cam.y / TILE);
  const tx1 = Math.ceil((cam.x + view.w) / TILE) - 1;
  const ty1 = Math.ceil((cam.y + view.h) / TILE) - 1;
  for (let ty = ty0; ty <= ty1; ty++) {
    for (let tx = tx0; tx <= tx1; tx++) {
      const inside = tx >= 0 && ty >= 0 && tx < cols && ty < rows;
      const art = inside ? area.legend[area.rows[ty]![tx]!]!.art : 'grass';
      drawTile(ctx, art, tx * TILE - cam.x, ty * TILE - cam.y, season);
    }
  }
}

/** What the spots look like right now: each bed's state, and whether each bush and fruit tree has food, by slot. */
export interface ThingState { bed(slot: number): BedState['kind']; bushReady(slot: number): boolean; treeReady?(slot: number): boolean }

/** Every bed empty and every bush and tree full: the world as a fresh save shows it (and as the v0.19.0 marketing cards drew it). */
const FRESH: ThingState = { bed: () => 'empty', bushReady: () => true, treeReady: () => true };

/** The art a thing draws as, from its state; the pond (and the two-celled house) have none of their own. */
function thingArt(t: WorldThing, state: ThingState): ThingArt | undefined {
  switch (t.kind) {
    case 'bed': return `bed-${state.bed(t.slot ?? 0)}`;
    case 'bush': return state.bushReady(t.slot ?? 0) ? 'bush' : 'bush-bare';
    case 'fruit-tree': return (state.treeReady?.(t.slot ?? 0) ?? true) ? 'fruit-tree' : 'fruit-tree-bare';
    case 'pond': case 'house': return undefined;
    default: return t.kind;
  }
}

/**
 * One sprite per thing, its art's bottom centre on its footprint's, drawn from its state: beds by their state, a
 * searched bush bare. The nest holds up to 4 incubating eggs. The pond's sprite draws nothing; its tiles show it.
 */
export function thingSprites(things: readonly WorldThing[], cam: Pt, eggs: readonly Egg[], tMs: number, state: ThingState = FRESH): WorldSprite[] {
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
      const art = thingArt(t, state);
      if (!art) return;
      drawThing(ctx, art, cx - CELL / 2, top);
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

/**
 * A small pebble ring on each Yard decor spot with no piece placed, its bottom centre on the bottom centre of the spot's
 * tile (a hilltop spot's on the bank). It lies flat, so it sorts at its tile's top: anyone standing on the spot draws
 * over it. Drawing only: a spot never closes its tile.
 */
export function decorSpotSprites(placements: readonly DecorPlacement[] | undefined, cam: Pt): WorldSprite[] {
  const taken = new Set((placements ?? []).map((pl) => pl.slot));
  return YARD_DECOR_TILES.flatMap((tile, slot) => {
    if (taken.has(slot)) return [];
    const feet = (tile.ty + 1) * TILE;
    const x = tile.tx * TILE + TILE / 2 - CELL / 2 - cam.x;
    const y = feet - CELL - cam.y;
    return [{ feet: tile.ty * TILE, draw: (ctx: CanvasRenderingContext2D) => drawThing(ctx, 'decor-spot', x, y) }];
  });
}

/** One world frame: the area's tiles (the Yard's by default), then every sprite by feet y (a tie keeps list order). */
export function drawWorldFrame(ctx: CanvasRenderingContext2D, cam: Pt, view: View, season: SeasonKey | undefined, sprites: readonly WorldSprite[], area: Area = AREAS.yard): void {
  drawYardTiles(ctx, cam, view, season, area);
  for (const s of [...sprites].sort((a, b) => a.feet - b.feet)) s.draw(ctx);
}
