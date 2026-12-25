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

export type TileArt = 'grass' | 'tuft' | 'flowers' | 'path' | 'bank' | 'bank-edge' | 'fence-h' | 'fence-v';
/** tiles.png order. */
export const TILE_ART: readonly TileArt[] = ['grass', 'tuft', 'flowers', 'path', 'bank', 'bank-edge', 'fence-h', 'fence-v'];

/** house-l and house-r are the two halves of one 128 px wide house. */
export type ThingArt = 'house-l' | 'house-r' | 'tree' | 'bush' | 'nest' | 'board';
/** world.png order. */
export const THING_ART: readonly ThingArt[] = ['house-l', 'house-r', 'tree', 'bush', 'nest', 'board'];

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

/** Draws one tile, TILE px square, with its top-left at (x, y), in the season's colours (the path in PATH_COLORS). Nothing before the sheet loads. */
export function drawTile(ctx: CanvasRenderingContext2D, art: TileArt, x: number, y: number, season?: SeasonKey): void {
  const i = TILE_ART.indexOf(art);
  if (!tiles || !tiles.frames[i]) return;
  const fixed = art === 'path';
  const key = fixed ? 'fixed:path' : `${season ?? 'summer'}:${art}`;
  let img = painted.get(key);
  if (!img) {
    const form: FormDef = { id: 0, key: 'tile', name: 'Tile', rare: false, colors: fixed ? PATH_COLORS : tileColors(season) };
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
