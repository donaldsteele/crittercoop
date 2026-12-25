import { KEEPER_HAIRSTYLES, KEEPER_HAIR_COLORS, KEEPER_SHIRTS, KEEPER_SKINS, PALETTE } from '../data';
import type { KeeperLook } from '../core/types';
import type { Facing } from '../world/grid';
import { paintColors } from './recolor';
import { ART_SCALE, decodeSpriteSheet } from './sprites';
import type { IndexedSprite } from './sprites';

// Art data, not content: retunable, not frozen, never in a save. The option tables themselves (data/keeper.ts) are
// frozen; what each option paints is not.
//
// The player's keeper (v0.19.0). keeper.png (art/sprites/keeper.txt) holds the body: down0-2, up0-2 and side0-2 (facing
// right), 48 px frames in role key colours (1 outline, 2 shirt, 3 skin, 4 trousers, 5 eyes, 6 shine, 7 skin shade,
// 8 shoes). keeper-hair.png holds <style>-down, -up and -side for each KEEPER_HAIRSTYLES key (1 outline, 2 hair,
// 3 hair light), drawn over the head at its frame-0 place and dropped with it on a step (KEEPER_HEAD_DY).

/** The keeper's box side in blocks: KEEPER_BLOCKS · p canvas px, from 48 art px frames. */
export const KEEPER_BLOCKS = 24;
const FRAME = KEEPER_BLOCKS * ART_SCALE;

/** Skin per KEEPER_SKINS row (light, warm, tan, deep): natural tones, not PALETTE entries. */
export const SKIN_HEX: readonly string[] = ['#f6d3b8', '#dfa77e', '#a8683f', '#5e3a24'];
/** Each skin's shading, one step darker, and still lighter than the plum outline. */
export const SKIN_SHADE_HEX: readonly string[] = ['#e6b795', '#c98a5f', '#8c5230', '#533523'];
/** Hair per KEEPER_HAIR_COLORS row, as PALETTE [main, light]. */
export const HAIR_COLORS: readonly (readonly [number, number])[] = [[1, 14], [14, 3], [4, 7], [7, 8], [15, 2], [13, 6]];
/** Shirt per KEEPER_SHIRTS row, as a PALETTE index. */
export const SHIRT_COLORS: readonly number[] = [5, 9, 7, 11, 13, 4];
/** Art px the head drops per walk frame; the hair layer follows. */
export const KEEPER_HEAD_DY: readonly number[] = [0, 1, 1];

const OUTLINE = 0; // plum
const TROUSERS = 14; // dusk
const EYES = 1; // deep plum
const SHINE = 2; // cream
const SHOES = 1; // deep plum

const VIEWS = ['down', 'up', 'side'] as const;
const BODY_URL = '/sprites/keeper.png';
const HAIR_URL = '/sprites/keeper-hair.png';

let body: IndexedSprite | undefined;
let hair: IndexedSprite | undefined;
const painted = new Map<string, HTMLCanvasElement>();

/** Loads the body and hair sheets. Never rejects: until both have loaded, no keeper is drawn. */
export async function preloadKeeperArt(): Promise<void> {
  const [b, h] = await Promise.all([decodeSpriteSheet(BODY_URL, FRAME, FRAME), decodeSpriteSheet(HAIR_URL, FRAME, FRAME)]);
  body = b;
  hair = h;
}

/** An option index, or 0 when it is outside its table. */
const option = (i: number, length: number): number => (Number.isInteger(i) && i >= 0 && i < length ? i : 0);

function cached(key: string, sheet: IndexedSprite, frame: number, colors: () => (string | null)[]): HTMLCanvasElement | null {
  if (!sheet.frames[frame]) return null;
  let c = painted.get(key);
  if (!c) { c = paintColors(sheet, frame, colors()); painted.set(key, c); }
  return c;
}

/**
 * Draws the keeper with its top-left at (x, y), KEEPER_BLOCKS · p px square: the body, then the hair, which drops with
 * the head on a step. `left` is the side frame mirrored. An out-of-range option draws as option 0; nothing is drawn
 * before both sheets load.
 */
export function drawKeeper(
  ctx: CanvasRenderingContext2D, look: KeeperLook, x: number, y: number, p: number, facing: Facing, frame: 0 | 1 | 2,
): void {
  if (!body || !hair) return;
  const skin = option(look.skin, KEEPER_SKINS.length);
  const style = option(look.hair, KEEPER_HAIRSTYLES.length);
  const hairColor = option(look.hairColor, KEEPER_HAIR_COLORS.length);
  const shirt = option(look.shirt, KEEPER_SHIRTS.length);
  const f = option(frame, KEEPER_HEAD_DY.length);
  const view = VIEWS.indexOf(facing === 'left' || facing === 'right' ? 'side' : facing);
  const bodyFrame = view * 3 + f;
  const hairFrame = style * 3 + view;
  const b = cached(`body:${skin}:${shirt}:${bodyFrame}`, body, bodyFrame, () => [
    null, PALETTE[OUTLINE]!, PALETTE[SHIRT_COLORS[shirt]!]!, SKIN_HEX[skin]!, PALETTE[TROUSERS]!,
    PALETTE[EYES]!, PALETTE[SHINE]!, SKIN_SHADE_HEX[skin]!, PALETTE[SHOES]!,
  ]);
  const [main, light] = HAIR_COLORS[hairColor]!;
  const h = cached(`hair:${style}:${hairColor}:${hairFrame}`, hair, hairFrame, () => [null, PALETTE[OUTLINE]!, PALETTE[main]!, PALETTE[light]!]);
  if (!b || !h) return;
  const size = KEEPER_BLOCKS * p;
  const dy = (KEEPER_HEAD_DY[f]! * p) / ART_SCALE;
  ctx.imageSmoothingEnabled = false;
  if (facing === 'left') {
    ctx.save();
    ctx.translate(x + size, y);
    ctx.scale(-1, 1);
    ctx.drawImage(b, 0, 0, size, size);
    ctx.drawImage(h, 0, dy, size, size);
    ctx.restore();
  } else {
    ctx.drawImage(b, x, y, size, size);
    ctx.drawImage(h, x, y + dy, size, size);
  }
}
