import type { Backdrop } from '../core/postcard';
import type { PetEntry } from '../core/types';
import { PALETTE, TRINKETS, getPlace } from '../data';
import type { DecorPlacement } from '../data';
import { groundDecor } from './decorArt';
import type { ExpeditionIcon } from './expeditionArt';
import { drawExpeditionIcon } from './expeditionArt';
import { drawPetStill, drawsAdultArt, spriteSize } from './petRenderer';
import type { SeasonKey } from '../data/seasons';
import { drawClouds, drawSeasonSky, yardLook } from './scenery';
import type { SceneColors } from './scenery';
import { fillRoundRect, linear, rgba, roundRectPath, shade } from './soft/softKit';
import { drawSoftBackdrop, drawSoftGlow, softBackdropReady } from './soft/softScene';
import type { BackdropParts } from './soft/softScene';

// The postcard (v0.13.0): a 1200 × 800 picture of one pet in the coop yard or a trip spot, in a soft cream card with
// round corners, its caption on a label across the top and a footer underneath. The backdrop is the side-on scene in
// the soft style (soft/softScene.ts), one picture at the card's own size; the place icons, the pet and its hat are soft
// pictures too, each made at the size it lands.

export const POSTCARD_W = 1200, POSTCARD_H = 800;

const PLUM = PALETTE[0]!;
const CREAM = PALETTE[2]!;
/** The card's text is in the game's font, with the same fallbacks as theme.css for a character it lacks. */
export const POSTCARD_FONT = '"Fredoka", ui-rounded, system-ui, sans-serif';

/** A trip spot's colours; `sunny` spots have the sun and clouds overhead, `dark` ones a glow behind the pet so it stands out. */
export interface SpotScene extends SceneColors { sunny: boolean; dark: boolean }

/** One row per place in data/places.ts. */
export const SPOT_SCENES: Record<number, SpotScene> = {
  1: { sky: PALETTE[8]!, haze: PALETTE[2]!, hill: PALETTE[9]!, ground: PALETTE[11]!, sunny: true, dark: false }, // Mossy Woods: butter light over teal woods
  2: { sky: PALETTE[1]!, haze: PALETTE[14]!, hill: PALETTE[0]!, ground: PALETTE[14]!, sunny: false, dark: true }, // Crystal Caves: deep plum dark
  3: { sky: PALETTE[15]!, haze: PALETTE[2]!, hill: PALETTE[13]!, ground: PALETTE[2]!, sunny: true, dark: false }, // Cloud Peaks: lavender peaks, snow
  4: { sky: PALETTE[10]!, haze: PALETTE[15]!, hill: PALETTE[9]!, ground: PALETTE[3]!, sunny: true, dark: false }, // Sunken Shore: teal sea, sand
  5: { sky: PALETTE[10]!, haze: PALETTE[15]!, hill: PALETTE[11]!, ground: PALETTE[12]!, sunny: true, dark: false }, // Old Orchard: a sunny orchard, one look all year
};

// The picture window inside the border, and the scene's block size: one pet layout pixel, so the backdrop matches the
// adult as the Coop's does (an adult is drawn at base 6 on a context scaled by 2; a baby, at base 8 so it isn't tiny).
const PIC = { x: 32, y: 32, w: 1136, h: 672 };
const P = 12;
const GROUND_Y = 40 * P;
const FEET_Y = GROUND_Y + 8 * P;
const CLOUDS: readonly (readonly [number, number])[] = [[14, 12], [64, 15]];
const TUFTS: readonly (readonly [number, number])[] = [[0.03, -1], [0.3, -1], [0.66, -1], [0.95, -1], [0.14, 3], [0.82, 4], [0.5, 12]];
/** Props as [x, bottom y, scale]: the place's icon far back on the horizon, at the left, and large in front at the right. */
const PROPS: readonly (readonly [number, number, number])[] = [[52, GROUND_Y + 6 * P, 8], [796, GROUND_Y + P, 6], [PIC.w - 200, GROUND_Y + 10 * P, 10]];

/** Sets the font at `px`, shrunk in 2 px steps (to `min`) until `text` fits `maxW`. Returns the size used. */
function fitFont(ctx: CanvasRenderingContext2D, text: string, weight: number, px: number, min: number, maxW: number): number {
  let size = px;
  ctx.font = `${weight} ${size}px ${POSTCARD_FONT}`;
  while (size > min && ctx.measureText(text).width > maxW) {
    size -= 2;
    ctx.font = `${weight} ${size}px ${POSTCARD_FONT}`;
  }
  return size;
}

/** The picture window's corner radius. */
const PIC_R = 20;
/** The soft panels' edge: their cream a shade darker. */
const RIM = shade(CREAM, -0.14);

/**
 * A soft cream panel's face over its rim (already painted at x, y, w, h): lit a little towards the top left, and in
 * from the rim by `edge` at the left, top and right and twice that at the bottom (the light is from the top left).
 */
function softFace(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, edge: number): void {
  fillRoundRect(ctx, x + edge, y + edge, w - 2 * edge, h - 3 * edge, r - edge,
    linear(ctx, x, y, x + w * 0.4, y + h, [[0, shade(CREAM, 0.6)], [0.5, CREAM], [1, shade(CREAM, -0.03)]]));
}

/**
 * The card: a soft cream panel with round corners, and the picture window sunk into it (its rim shaded at the top, lit
 * at the bottom). The rim colour fills the whole card first, corners too, so the shared picture has no see-through
 * corners (an app that turns it into a JPEG would paint them black).
 */
function drawCard(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = RIM;
  ctx.fillRect(0, 0, POSTCARD_W, POSTCARD_H);
  softFace(ctx, 0, 0, POSTCARD_W, POSTCARD_H, 32, 4);
  fillRoundRect(ctx, PIC.x - 6, PIC.y - 6, PIC.w + 12, PIC.h + 12, PIC_R + 6,
    linear(ctx, 0, PIC.y - 6, 0, PIC.y + PIC.h + 6, [[0, shade(CREAM, -0.24)], [0.5, shade(CREAM, -0.14)], [1, shade(CREAM, 0.4)]]));
}

/**
 * A card's backdrop: its place (a spot's) and scene colours, the yard's season (a spot is one scene all year), whether
 * the sun is out, and the parts of its still picture (drawSoftBackdrop's sky, sun, hills with the yard's hilltop
 * pieces, and meadow).
 */
function stillOf(backdrop: Backdrop, season?: SeasonKey, decor?: readonly DecorPlacement[]) {
  const place = backdrop.kind === 'spot' ? getPlace(backdrop.placeId) : undefined;
  const scene = place ? SPOT_SCENES[place.id] : undefined;
  const yard = scene ? undefined : season;
  const colors: SceneColors = scene ?? yardLook(yard);
  const cols = Math.ceil(PIC.w / P);
  const sunny = scene?.sunny ?? true;
  const parts: BackdropParts = { p: P, tufts: TUFTS, ...(sunny ? { sun: [cols - 14, 10] as const } : {}), ...(!scene && decor ? { back: decor } : {}) };
  return { place, scene, yard, colors, sunny, parts };
}

/**
 * Whether drawPostcard with this backdrop draws its still picture as one blit, the picture painted; if not, paints a
 * few slices of it now and answers false (softScene's softBackdropReady), so a screen can hold the card's first draw
 * until it is (PostcardScreen does). On the card's own context, with no transform, as drawPostcard gets it.
 */
export function postcardReady(ctx: CanvasRenderingContext2D, o: { backdrop: Backdrop; season?: SeasonKey; decor?: readonly DecorPlacement[] }): boolean {
  const { colors, parts } = stillOf(o.backdrop, o.season, o.decor);
  return softBackdropReady(ctx, PIC.w, PIC.h, GROUND_Y, colors, parts);
}

/** The backdrop in picture coordinates: the yard's scenery, or a spot's in its colours with its icon as props (and a glow behind a pet `petSize` px tall when it is dark). */
function drawScene(ctx: CanvasRenderingContext2D, backdrop: Backdrop, petSize: number, season?: SeasonKey, decor?: readonly DecorPlacement[]): void {
  const { place, scene, yard, colors, sunny, parts } = stillOf(backdrop, season, decor);
  // sky, sun, hills (the yard's hilltop pieces on them) and meadow: one picture
  drawSoftBackdrop(ctx, PIC.w, PIC.h, GROUND_Y, colors, parts);
  if (sunny) drawClouds(ctx, PIC.w, P, CLOUDS, 0, true);
  if (!scene) drawSeasonSky(ctx, yard, PIC.w, GROUND_Y, P, 0, true);
  if (!scene) for (const row of ['back', 'front'] as const) for (const piece of groundDecor(decor, PIC.w, GROUND_Y, P, row, 1)) piece.draw(ctx);
  if (scene?.dark) drawSoftGlow(ctx, PIC.w / 2, FEET_Y - petSize * 0.4, petSize * 0.75, petSize * 0.66);
  if (place) for (const [x, bottom, scale] of PROPS) drawExpeditionIcon(ctx, place.key as ExpeditionIcon, x, bottom - 16 * scale, scale);
}

/** The caption on a soft cream label centred along the top of the picture, with a soft shadow on the scene below it. */
function drawCaption(ctx: CanvasRenderingContext2D, caption: string): void {
  if (!caption) return;
  fitFont(ctx, caption, 700, 44, 24, PIC.w - 96);
  const w = Math.min(PIC.w - 48, 6 * Math.ceil((ctx.measureText(caption).width + 56) / 6));
  const x = PIC.x + Math.round((PIC.w - w) / 12) * 6;
  fillRoundRect(ctx, x + 2, PIC.y + 30, w - 4, 72, 26, rgba(PLUM, 0.16));
  fillRoundRect(ctx, x, PIC.y + 24, w, 72, 26, RIM);
  softFace(ctx, x, PIC.y + 24, w, 72, 26, 3);
  ctx.fillStyle = PLUM;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(caption, PIC.x + PIC.w / 2, PIC.y + 24 + 38);
}

function footerText(entry: PetEntry, coopName: string, date: number): string {
  const trinket = entry.life.wearing === undefined ? undefined : TRINKETS.find((t) => t.id === entry.life.wearing);
  const who = trinket ? `${entry.pet.name}, wearing the ${trinket.name}` : entry.pet.name;
  const day = new Date(date).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  return `${who} · ${coopName} · ${day} · Critter Coop`;
}

/** Draws the whole card on a POSTCARD_W × POSTCARD_H context with no transform. */
export function drawPostcard(ctx: CanvasRenderingContext2D, o: { entry: PetEntry; coopName: string; backdrop: Backdrop; caption: string; date: number; season?: SeasonKey; decor?: readonly DecorPlacement[] }): void {
  ctx.imageSmoothingEnabled = false;
  drawCard(ctx);
  ctx.save();
  ctx.beginPath();
  roundRectPath(ctx, PIC.x, PIC.y, PIC.w, PIC.h, PIC_R);
  ctx.clip();
  ctx.translate(PIC.x, PIC.y);
  const base = drawsAdultArt(o.entry.pet) ? 6 : 8;
  const size = spriteSize(o.entry.pet, base);
  drawScene(ctx, o.backdrop, 2 * size, o.season, o.decor);
  ctx.scale(2, 2);
  drawPetStill(ctx, o.entry, Math.round(PIC.w / 4 - size / 2), Math.round(FEET_Y / 2 - size), base);
  ctx.restore();
  drawCaption(ctx, o.caption);
  const footer = footerText(o.entry, o.coopName, o.date);
  fitFont(ctx, footer, 400, 30, 14, PIC.w);
  ctx.fillStyle = PLUM;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(footer, POSTCARD_W / 2, (PIC.y + PIC.h + 4 + POSTCARD_H - 4) / 2);
}
