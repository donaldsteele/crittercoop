import { PALETTE } from '../data';
import type { FormDef, PatternDef, SeasonKey } from '../data';
import { TILE } from '../world/grid';
import { paintFrame } from './recolor';
import { yardLook } from './scenery';
import { decodeSpriteSheet } from './sprites';
import type { IndexedSprite } from './sprites';

// Art data, not content: retunable, not frozen, never in a save.
//
// The walkable yard's art (v0.19.0). tiles.png (art/sprites/tiles.txt) holds one 32 px tile per TILE_ART key in role
// key colours, recoloured per season from the yard's look; world.png (art/sprites/world.txt) holds one 64 px cell per
// THING_ART key in fixed colours. Both are drawn one art px to one canvas px (ART_SCALE art px per WORLD_P block).

export type TileArt = 'grass' | 'tuft' | 'flowers' | 'path' | 'bank' | 'bank-edge' | 'fence-h' | 'fence-v' | 'water' | 'water-edge' | 'gate';
/**
 * tiles.png order, append-only. water-edge is the bank row along the pond's top edge (v0.20.0). 'gate' (v0.21.0) is the gap
 * in a side fence where one area opens into the next, painted in the season's colours like the fence.
 */
export const TILE_ART: readonly TileArt[] = ['grass', 'tuft', 'flowers', 'path', 'bank', 'bank-edge', 'fence-h', 'fence-v', 'water', 'water-edge', 'gate'];

/**
 * house-l and house-r are the two halves of one 128 px wide house. From v0.20.0: a garden bed in each of its four states,
 * the bush with no berries, the cooking pot and the toy box (each one tile wide), and the small bobber and ball (at most
 * 12 px, at the bottom centre of the cell). From v0.21.0: the Orchard's fruit tree, with fruit and shaken bare (one
 * silhouette, the size of `tree`), the festival stall (two tiles wide, filling its 64 px cell), the pebble ring drawn on an
 * empty decor spot (at most 24 px) and the "!" alert drawn over a pet (at most 16 px), both at the bottom centre of the cell.
 */
export type ThingArt =
  | 'house-l' | 'house-r' | 'tree' | 'bush' | 'nest' | 'board'
  | 'bed-empty' | 'bed-dry' | 'bed-growing' | 'bed-ripe' | 'bush-bare' | 'pot' | 'toybox' | 'bobber' | 'ball'
  // v0.21.0. ('stall' came into the type before 'fruit-tree', ahead of their frames; the sheet order is THING_ART's.)
  | 'stall' | 'fruit-tree' | 'fruit-tree-bare' | 'decor-spot' | 'alert';
/** world.png order, append-only. */
export const THING_ART: readonly ThingArt[] = [
  'house-l', 'house-r', 'tree', 'bush', 'nest', 'board',
  'bed-empty', 'bed-dry', 'bed-growing', 'bed-ripe', 'bush-bare', 'pot', 'toybox', 'bobber', 'ball',
  'fruit-tree', 'fruit-tree-bare', 'stall', 'decor-spot', 'alert',
];

/** A thing's cell side in art px (and canvas px). */
const THING = 64;
const TILE_URL = '/sprites/tiles.png';
const THING_URL = '/sprites/world.png';
const NO_PATTERN: PatternDef = { id: 0, key: 'none', name: 'None', pixels: [] };

let tiles: IndexedSprite | undefined;
let things: HTMLImageElement | undefined;
const painted = new Map<string, HTMLCanvasElement>(); // season:art

/** Loads both sheets. Never rejects: a sheet that fails to load just draws nothing. */
export async function preloadWorldArt(): Promise<void> {
  const loadThings = async (): Promise<void> => {
    try {
      const img = new Image();
      img.src = THING_URL;
      await img.decode();
      things = img;
    } catch {
      // no sheet, no things
    }
  };
  await Promise.all([decodeSpriteSheet(TILE_URL, TILE, TILE).then((s) => { tiles = s; }), loadThings()]);
}

/** A tile's role colours in a season, as PALETTE indexes: the yard's ground, tuft, hill, petals, haze and flower heart. */
export function tileColors(season?: SeasonKey): FormDef['colors'] {
  const look = yardLook(season);
  const idx = (hex: string): number => PALETTE.indexOf(hex);
  return {
    outline: 0, main: idx(look.ground), light: idx(look.tuft), accent: idx(look.hill),
    eye: idx(look.petals[0]), shine: idx(look.haze), pattern: idx(look.petals[1]), extra: idx(look.heart),
  };
}

/**
 * The path's own colours, the same in every season: a warm golden dirt path (role shine) with orange stones (role accent) in
 * plum outlines, as PALETTE indexes. It reads on green summer grass and on the cream winter ground alike.
 */
export const PATH_COLORS: FormDef['colors'] = { outline: 0, main: 3, light: 3, accent: 4, eye: 3, shine: 7, pattern: 3, extra: 3 };

/**
 * The pond's own colours, the same in every season (the season roles have no blue): teal water (role main), mint ripples
 * (role light), frost glints (role shine) in plum outlines; water-edge's lip is leaf (role accent) with sprout tufts (role
 * pattern) over a dusk bank (role eye). As PALETTE indexes.
 */
export const WATER_COLORS: FormDef['colors'] = { outline: 0, main: 9, light: 10, accent: 11, eye: 14, shine: 15, pattern: 12, extra: 3 };

/** Tiles painted from a fixed table instead of the season's colours. */
const FIXED_TILES: Partial<Record<TileArt, FormDef['colors']>> = { path: PATH_COLORS, water: WATER_COLORS, 'water-edge': WATER_COLORS };

/**
 * Draws one tile, TILE px square, with its top-left at (x, y), in the season's colours (the path in PATH_COLORS, the pond in
 * WATER_COLORS). Nothing before the sheet loads.
 */
export function drawTile(ctx: CanvasRenderingContext2D, art: TileArt, x: number, y: number, season?: SeasonKey): void {
  const i = TILE_ART.indexOf(art);
  if (!tiles || !tiles.frames[i]) return;
  const fixed = FIXED_TILES[art];
  const key = fixed ? `fixed:${art}` : `${season ?? 'summer'}:${art}`;
  let img = painted.get(key);
  if (!img) {
    const form: FormDef = { id: 0, key: 'tile', name: 'Tile', rare: false, colors: fixed ?? tileColors(season) };
    img = paintFrame(tiles, i, form, NO_PATTERN);
    painted.set(key, img);
  }
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, x, y, TILE, TILE);
}

/** Draws one thing's 64 px cell with its top-left at (x, y). Nothing before the sheet loads. */
export function drawThing(ctx: CanvasRenderingContext2D, art: ThingArt, x: number, y: number): void {
  const i = THING_ART.indexOf(art);
  if (!things || i < 0) return;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(things, i * THING, 0, THING, THING, x, y, THING, THING);
}
