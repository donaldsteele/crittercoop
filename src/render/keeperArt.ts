import { KEEPER_HAIRSTYLES, KEEPER_HAIR_COLORS, KEEPER_SHIRTS, KEEPER_SKINS, PALETTE } from '../data';
import type { KeeperLook } from '../core/types';
import type { Facing } from '../world/grid';
import { canvasDensity } from './soft/softCache';
import { softDensity } from './soft/softKit';
import { KEEPER_BOB, drawSoftKeeper } from './soft/softKeeper';

// Art data, not content: retunable, not frozen, never in a save. The option tables themselves (data/keeper.ts) are
// frozen; what each option paints is not.
//
// The player's keeper (v0.19.0), drawn in the soft style since soft art phase 1 (render/soft/softKeeper.ts): these
// tables give each option's colours, and drawKeeper resolves a saved look into them.

/** The keeper's box side in blocks: KEEPER_BLOCKS · p canvas px (a 48 art px frame). */
export const KEEPER_BLOCKS = 24;

/** Skin per KEEPER_SKINS row (light, warm, tan, deep): natural tones, not PALETTE entries. */
export const SKIN_HEX: readonly string[] = ['#f6d3b8', '#dfa77e', '#a8683f', '#5e3a24'];
/** Each skin's shading, one step darker, and still lighter than the plum outline. */
export const SKIN_SHADE_HEX: readonly string[] = ['#e6b795', '#c98a5f', '#8c5230', '#533523'];
/** Hair per KEEPER_HAIR_COLORS row, as PALETTE [main, light]. */
export const HAIR_COLORS: readonly (readonly [number, number])[] = [[1, 14], [14, 3], [4, 7], [7, 8], [15, 2], [13, 6]];
/** Shirt per KEEPER_SHIRTS row, as a PALETTE index. */
export const SHIRT_COLORS: readonly number[] = [5, 9, 7, 11, 13, 4];
/** Art px the head (and the body under it) drops per walk frame. */
export const KEEPER_HEAD_DY: readonly number[] = KEEPER_BOB;

/** The keeper is drawn, not loaded: resolves at once. Kept for the callers that wait on it. */
export async function preloadKeeperArt(): Promise<void> {}

/** An option index, or 0 when it is outside its table. */
const option = (i: number, length: number): number => (Number.isInteger(i) && i >= 0 && i < length ? i : 0);

/**
 * Draws the keeper with its top-left at (x, y), KEEPER_BLOCKS · p px square, feet on the box's bottom edge. `left` is
 * `right` mirrored; frame 0 stands, 1 and 2 are the two steps. An out-of-range option (or frame) draws as option 0.
 * `density` is the canvas's backing px per canvas px: the world's soft density by default; a canvas of its own density
 * (the keeper creator, the gallery) passes it, so the cached picture is painted at the size it is drawn.
 */
export function drawKeeper(
  ctx: CanvasRenderingContext2D, look: KeeperLook, x: number, y: number, p: number, facing: Facing, frame: 0 | 1 | 2,
  density: number = canvasDensity(ctx, softDensity()),
): void {
  const skin = option(look.skin, KEEPER_SKINS.length);
  const style = option(look.hair, KEEPER_HAIRSTYLES.length);
  const hairColor = option(look.hairColor, KEEPER_HAIR_COLORS.length);
  const shirt = option(look.shirt, KEEPER_SHIRTS.length);
  const f = option(frame, KEEPER_HEAD_DY.length) as 0 | 1 | 2;
  const [main, light] = HAIR_COLORS[hairColor]!;
  drawSoftKeeper(ctx, {
    skin: SKIN_HEX[skin]!,
    skinShade: SKIN_SHADE_HEX[skin]!,
    hair: PALETTE[main]!,
    hairLight: PALETTE[light]!,
    shirt: PALETTE[SHIRT_COLORS[shirt]!]!,
    style: KEEPER_HAIRSTYLES[style]!.key,
  }, x, y, KEEPER_BLOCKS * p, facing, f, density);
}
