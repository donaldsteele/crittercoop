import type { Egg } from '../core/types';
import type { BedState } from '../core/worldGather';
import { YARD_SLOTS, getSpecies, type DecorPlacement, type SeasonKey } from '../data';
import { TILE, WORLD_P, type Pt, type View } from '../world/grid';
import { AREAS, type Area } from '../world/area';
import { YARD_DECOR_TILES, type WorldThing } from '../world/yard';
import { drawDecor } from './decorArt';
import { drawEgg } from './petRenderer';
import { drawGroundMotion, drawSwaying, sways } from './soft/softAmbient';
import { softEggNestLift } from './soft/softEgg';
import { drawGround } from './soft/softGround';
import { drawLight } from './soft/softLight';
import { drawNestFront, drawSoftThing, type SoftThing } from './soft/softThings';

/** Something drawn in the world, in feet order. */
export interface WorldSprite { feet: number; draw: (ctx: CanvasRenderingContext2D) => void }

/** How many eggs fit in the nest. */
const NEST_EGGS = 4;
const EGG_BASE = 2;
/** An egg's top in the nest, above the nest's feet: its 32 px square rests 6 px above them, its base down in the bowl. */
const EGG_TOP = 38;
const EGG_PX = 16 * EGG_BASE;

/** How many px higher an egg sits in the nest: a hybrid egg whose mark is at its base (softEggNestLift) stands clear. */
function nestLift(egg: Egg): number {
  const species = getSpecies(egg.speciesId);
  return species?.kind === 'hybrid' ? Math.round((softEggNestLift(species.key) * EGG_PX) / 100) : 0;
}

/**
 * What the spots look like right now: each bed's state, and whether each bush and fruit tree has food, by slot; and the
 * season the world is in (none when seasons are off), which the trees, bushes and roofs show.
 */
export interface ThingState { bed(slot: number): BedState['kind']; bushReady(slot: number): boolean; treeReady?(slot: number): boolean; season?: SeasonKey }

/** Every bed empty and every bush and tree full: the world as a fresh save shows it (and as the v0.19.0 marketing cards drew it). */
const FRESH: ThingState = { bed: () => 'empty', bushReady: () => true, treeReady: () => true };

/** The art a thing draws as, from its state; the pond has none (the ground shows it). */
function thingArt(t: WorldThing, state: ThingState): SoftThing | undefined {
  switch (t.kind) {
    case 'bed': return `bed-${state.bed(t.slot ?? 0)}`;
    case 'bush': return state.bushReady(t.slot ?? 0) ? 'bush' : 'bush-bare';
    case 'fruit-tree': return (state.treeReady?.(t.slot ?? 0) ?? true) ? 'fruit-tree' : 'fruit-tree-bare';
    case 'pond': return undefined;
    default: return t.kind;
  }
}

/**
 * One sprite per thing, its soft picture's feet-centre on its footprint's bottom centre, drawn from its state (beds by
 * their state, a searched bush or shaken tree bare) in the state's season. The nest holds up to 4 incubating soft eggs,
 * sitting down in its bowl, its front drawn over their bottoms (pictures blitted unscaled, so the smoothing is left as
 * it is). The pond's sprite draws nothing; the ground shows it. When `moving`, tree and bush crowns sway in the breeze
 * at tMs (a small shear of their picture); otherwise every thing is its plain picture.
 */
export function thingSprites(things: readonly WorldThing[], cam: Pt, eggs: readonly Egg[], tMs: number, state: ThingState = FRESH, moving = false): WorldSprite[] {
  return things.map((t) => {
    const feet = (t.ty + t.h) * TILE;
    const cx = (t.tx + t.w / 2) * TILE - cam.x;
    const draw = (ctx: CanvasRenderingContext2D): void => {
      const art = thingArt(t, state);
      if (!art) return;
      if (moving && sways(art)) drawSwaying(ctx, art, cx, feet - cam.y, state.season, tMs, cx + cam.x);
      else drawSoftThing(ctx, art, cx, feet - cam.y, state.season);
      if (t.kind !== 'nest') return;
      const inNest = eggs.filter((e) => e.incubating).slice(0, NEST_EGGS);
      if (!inNest.length) return;
      // 32 px eggs, 10 px apart, sitting down in the bowl: the nest's front goes over their bottoms
      inNest.forEach((egg, i) => {
        const dx = (i - (inNest.length - 1) / 2) * 10;
        drawEgg(ctx, egg, Math.round(cx - 16 + dx), feet - cam.y - EGG_TOP - nestLift(egg), EGG_BASE, tMs);
      });
      drawNestFront(ctx, cx, feet - cam.y, state.season);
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
    const cx = tile.tx * TILE + TILE / 2 - cam.x;
    const feetY = (tile.ty + 1) * TILE - cam.y;
    return [{ feet: tile.ty * TILE, draw: (ctx: CanvasRenderingContext2D) => drawSoftThing(ctx, 'decor-spot', cx, feetY) }];
  });
}

/**
 * One world frame: the area's soft ground (the Yard's by default) and the grass past it, the ground's motion at tMs when
 * `moving` (tufts swaying, ponds shimmering), then every sprite by feet y (a tie keeps list order), then the light over
 * it all. The sprites draw unsmoothed on the smooth canvas, as they did while some were pixel art; every one is a soft
 * picture now (pets, their hats, eggs and, since soft art phase 3, their overlays), blitted unscaled, so it does not touch
 * them. Smoothing is given back for the light.
 */
export function drawWorldFrame(
  ctx: CanvasRenderingContext2D, cam: Pt, view: View, season: SeasonKey | undefined, sprites: readonly WorldSprite[], area: Area = AREAS.yard,
  tMs = 0, moving = false,
): void {
  drawGround(ctx, cam, view, season, area);
  drawGroundMotion(ctx, area, cam, tMs, season, moving);
  const smooth = ctx.imageSmoothingEnabled ?? true;
  ctx.imageSmoothingEnabled = false;
  for (const s of [...sprites].sort((a, b) => a.feet - b.feet)) s.draw(ctx);
  ctx.imageSmoothingEnabled = smooth;
  drawLight(ctx, view, season);
}
