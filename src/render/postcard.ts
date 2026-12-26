import type { Backdrop } from '../core/postcard';
import type { PetEntry } from '../core/types';
import { PALETTE, TRINKETS, getPlace } from '../data';
import type { DecorPlacement } from '../data';
import { drawBackDecor, groundDecor } from './decorArt';
import type { ExpeditionIcon } from './expeditionArt';
import { drawExpeditionIcon } from './expeditionArt';
import { drawPetStill, drawsAdultArt, spriteSize } from './petRenderer';
import type { SeasonKey } from '../data/seasons';
import { drawClouds, drawGround, drawHills, drawSeasonHills, drawSeasonSky, drawSky, drawSun, yardLook } from './scenery';
import type { SceneColors } from './scenery';

// The postcard (v0.13.0): a 1200 × 800 picture of one pet in the coop yard or a trip spot, in a cream panel border
// with its caption on a label across the top and a footer underneath. The backdrop is pixel blocks and the place icons
// pixel art, both scaled by whole numbers; the pet and its hat are soft pictures, made at the size they land.

export const POSTCARD_W = 1200, POSTCARD_H = 800;

const PLUM = PALETTE[0]!;
const CREAM = PALETTE[2]!;
const SAND = PALETTE[3]!;
const FONT = '"Pixelify Sans", ui-monospace, monospace';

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
  ctx.font = `${weight} ${size}px ${FONT}`;
  while (size > min && ctx.measureText(text).width > maxW) {
    size -= 2;
    ctx.font = `${weight} ${size}px ${FONT}`;
  }
  return size;
}

/** A rectangle with its corners notched by `n`, like the game's panels, filled with the current colour over `edge`. */
function notchedBox(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, n: number, fill: string, edge: string, line: number): void {
  ctx.fillStyle = edge;
  ctx.fillRect(x + n, y, w - 2 * n, h);
  ctx.fillRect(x, y + n, w, h - 2 * n);
  ctx.fillStyle = fill;
  ctx.fillRect(x + n, y + line, w - 2 * n, h - 2 * line);
  ctx.fillRect(x + line, y + n, w - 2 * line, h - 2 * n);
}

/** The border: a cream panel with notched corners and a row of sand stamp perforations round its edge. */
function drawBorder(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = PLUM;
  ctx.fillRect(0, 0, POSTCARD_W, POSTCARD_H);
  notchedBox(ctx, 4, 4, POSTCARD_W - 8, POSTCARD_H - 8, 12, CREAM, CREAM, 0);
  ctx.fillStyle = SAND;
  for (let x = 24; x <= POSTCARD_W - 30; x += 24) { ctx.fillRect(x, 12, 6, 6); ctx.fillRect(x, POSTCARD_H - 18, 6, 6); }
  for (let y = 48; y <= POSTCARD_H - 54; y += 24) { ctx.fillRect(12, y, 6, 6); ctx.fillRect(POSTCARD_W - 18, y, 6, 6); }
  ctx.fillStyle = PLUM;
  ctx.fillRect(PIC.x - 4, PIC.y - 4, PIC.w + 8, PIC.h + 8);
}

/** The backdrop in picture coordinates: the yard's scenery, or a spot's in its colours with its icon as props (and a glow behind a pet `petSize` px tall when it is dark). */
function drawScene(ctx: CanvasRenderingContext2D, backdrop: Backdrop, petSize: number, season?: SeasonKey, decor?: readonly DecorPlacement[]): void {
  const place = backdrop.kind === 'spot' ? getPlace(backdrop.placeId) : undefined;
  const scene = place ? SPOT_SCENES[place.id] : undefined;
  const yard = scene ? undefined : season; // only the yard has a season; a spot is one scene all year
  const colors = scene ?? yardLook(yard);
  const cols = Math.ceil(PIC.w / P);
  drawSky(ctx, PIC.w, PIC.h, GROUND_Y, P, colors);
  if (scene?.sunny ?? true) {
    drawSun(ctx, cols - 14, 10, P);
    drawClouds(ctx, PIC.w, P, CLOUDS, 0, true);
  }
  if (!scene) drawSeasonSky(ctx, yard, PIC.w, GROUND_Y, P, 0, true);
  if (!scene) drawBackDecor(ctx, decor, PIC.w, GROUND_Y, P, 1);
  drawHills(ctx, PIC.w, GROUND_Y, P, colors);
  if (!scene) drawSeasonHills(ctx, yard, PIC.w, GROUND_Y, P);
  drawGround(ctx, PIC.w, PIC.h, GROUND_Y, P, TUFTS, colors);
  if (!scene) for (const row of ['back', 'front'] as const) for (const piece of groundDecor(decor, PIC.w, GROUND_Y, P, row, 1)) piece.draw(ctx);
  if (scene?.dark) drawGlow(ctx, PIC.w / 2, FEET_Y - petSize * 0.4, petSize * 0.75, petSize * 0.66);
  if (place) for (const [x, bottom, scale] of PROPS) drawExpeditionIcon(ctx, place.key as ExpeditionIcon, x, bottom - 16 * scale, scale);
}

/**
 * A soft glow behind the pet on a dark backdrop: a lavender oval inside a dusk one, with dithered edges, in 6 px
 * cells (one art pixel of the 2x art), centred at (cx, cy) in picture coordinates.
 */
function drawGlow(ctx: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number): void {
  const cell = 6;
  const steps: readonly (readonly [number, string, boolean])[] = [
    [0.5, PALETTE[13]!, false], [0.6, PALETTE[13]!, true], [0.95, PALETTE[14]!, false], [1.1, PALETTE[14]!, true],
  ];
  for (let y = Math.floor((cy - ry * 1.1) / cell); y * cell <= cy + ry * 1.1; y++) {
    for (let x = Math.floor((cx - rx * 1.1) / cell); x * cell <= cx + rx * 1.1; x++) {
      const d = ((x * cell + cell / 2 - cx) / rx) ** 2 + ((y * cell + cell / 2 - cy) / ry) ** 2;
      const step = steps.find(([r, , dither]) => d <= r && (!dither || (x + y) % 2 === 0));
      if (!step) continue;
      ctx.fillStyle = step[1];
      ctx.fillRect(x * cell, y * cell, cell, cell);
    }
  }
}

/** The caption on a cream label centred along the top of the picture. */
function drawCaption(ctx: CanvasRenderingContext2D, caption: string): void {
  if (!caption) return;
  fitFont(ctx, caption, 700, 44, 24, PIC.w - 96);
  const w = Math.min(PIC.w - 48, 6 * Math.ceil((ctx.measureText(caption).width + 56) / 6));
  const x = PIC.x + Math.round((PIC.w - w) / 12) * 6;
  notchedBox(ctx, x, PIC.y + 24, w, 72, 6, CREAM, PLUM, 6);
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
  drawBorder(ctx);
  ctx.save();
  ctx.beginPath();
  ctx.rect(PIC.x, PIC.y, PIC.w, PIC.h);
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
