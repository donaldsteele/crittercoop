import type { Stage } from '../../core/types';
import { ADULT_SIZE, BABY_SIZE } from '../sprites';
import { FALLBACK_DENSITY, canvasDensity, picture } from './softCache';
import { softDensity } from './softKit';
import { frameOf, paintFlat, patternOf, type PetPaint, type PetTones, type SoftSpecies } from './softPet';
import { SOFT_SPECIES } from './pets';

// Art, not frozen, never in a save: the path that draws a soft pet (soft art, phase 2). It holds the species registry
// (pets/index.ts) and the pictures; the kit it paints with (softPet.ts) imports neither.
//
// Two rules later work must keep:
// - The device scale is read from the context's transform alone. Every canvas applies its own density with
//   setTransform (PixelCanvas, the world), so the transform already holds it, with any zoom a caller adds (the coop's
//   ×2, a postcard's ×2, a spar's mirror). Never multiply by the density again: `density` stands in only when the
//   context cannot report its transform (a test stub).
// - A picture's backing is (box + 2 margins) × (box + 1 margin): the art may reach 2 layout px past the box's top
//   and sides, never below, so the margin is round the top and both sides only.

type G = CanvasRenderingContext2D;
type Pt = readonly [number, number];

/** How far a pet's art may reach past its box, in layout px of the stage: at the top and each side, never below. */
export const SOFT_PET_REACH = 2;

/** How far a pet's art may reach past its box (top and sides), as a fraction of the box: SOFT_PET_REACH of the stage's. */
export const softPetMargin = (stage: Stage): number => SOFT_PET_REACH / (stage === 'adult' ? ADULT_SIZE : BABY_SIZE);

/** The most device px a pet's box is painted at; past it the picture is scaled (never at the game's own sizes). */
const MOST_PX = 1024;

/** Backing px per canvas px of the canvas `ctx` draws on, when the context cannot say: the world's soft density, else 2. */
export function canvasDensityOf(ctx: G): number {
  const c = (ctx as { canvas?: { classList?: DOMTokenList } }).canvas;
  return canvasDensity(ctx, c?.classList?.contains?.('world-canvas') ? softDensity() : FALLBACK_DENSITY);
}

/** The context's current transform, if it can tell it (a test stub may not). */
function transformOf(ctx: G): DOMMatrix | undefined {
  if (typeof ctx.getTransform !== 'function') return undefined;
  const m = ctx.getTransform() as DOMMatrix | undefined;
  return m && [m.a, m.b, m.c, m.d, m.e, m.f].every(Number.isFinite) ? m : undefined;
}

/** Device px per unit drawn in: the transform's scale, which on a canvas already holds its density; else `density`. */
function deviceScale(m: DOMMatrix | undefined, density: number): number {
  const k = m ? Math.max(Math.hypot(m.a, m.b), Math.hypot(m.c, m.d)) : 0;
  return k > 0 ? k : density > 0 ? density : 1;
}

/** Device px per unit drawn in on `ctx` (its transform's scale; `density` when it cannot tell): the scale drawRectPicture paints at. */
export function deviceScaleOf(ctx: G, density: number): number {
  return deviceScale(transformOf(ctx), density);
}

/** (x, y) moved onto the nearest device pixel under the transform `m`. */
function snap(m: DOMMatrix | undefined, x: number, y: number, k: number): Pt {
  if (!m || m.b !== 0 || m.c !== 0 || m.a === 0 || m.d === 0) return [Math.round(x * k) / k, Math.round(y * k) / k];
  return [(Math.round(m.a * x + m.e) - m.e) / m.a, (Math.round(m.d * y + m.f) - m.f) / m.d];
}

const speciesFor = (key: string): SoftSpecies | undefined => (Object.hasOwn(SOFT_SPECIES, key) ? SOFT_SPECIES[key] : undefined);
/** A picture key part for a set of tones. */
export const tonesKey = (t: PetTones): string => `${t.dark}${t.main}${t.light}${t.accent}${t.eye}${t.shine}${t.pattern}${t.extra}`;

/** How drawBox draws a box: mirrored or not, the density when the context cannot report its transform, and the margin. */
export interface BoxOptions {
  /** Blit the picture mirrored into the same square. Default false. */
  flip?: boolean;
  /** Device px per unit when the context cannot report its transform (a test stub). */
  density: number;
  /** How far past the box (top and sides, never below) the paint may reach, as a share of the box. Default 0. */
  margin?: number;
}

/**
 * Blits (or, without a picture, paints) `paint` for the square `size` at (x, y): one picture made at the size it lands
 * on the screen (the box × the context's device scale, in whole device px, with `margin` of the box round its top and
 * sides), blitted unscaled on a device pixel; mirrored, the same picture is blitted mirrored into the same square.
 * `paint` paints into the unit box (100 × 100). Pets, eggs (softEgg.ts) and hats (softHats.ts) are all drawn through it.
 */
export function drawBox(ctx: G, key: string, x: number, y: number, size: number, paint: (g: G) => void, { flip = false, density, margin = 0 }: BoxOptions): void {
  const t = transformOf(ctx); // read once: everything below works from it
  const k = deviceScale(t, density);
  const want = Math.max(1, Math.round(size * k));
  const box = Math.min(MOST_PX, want);
  const m = Math.ceil(box * margin);
  const unit = (g: G): void => {
    g.translate(m, m);
    g.scale(box / 100, box / 100);
    paint(g);
  };
  const pic = picture(`${key}:${box}`, box + 2 * m, box + m, unit, 1);
  if (!pic) {
    ctx.save();
    ctx.translate(flip ? x + size : x, y);
    ctx.scale(flip ? -size / 100 : size / 100, size / 100);
    paint(ctx);
    ctx.restore();
    return;
  }
  // device px per destination unit: k, unless the box had to be capped
  const per = box === want ? k : box / size;
  const [sx, sy] = snap(t, x, y, k);
  const bw = box / per, mw = m / per;
  if (flip) {
    ctx.save();
    ctx.translate(sx + bw, sy);
    ctx.scale(-1, 1);
    ctx.drawImage(pic, -mw, -mw, pic.width / per, pic.height / per);
    ctx.restore();
  } else {
    ctx.drawImage(pic, sx - mw, sy - mw, pic.width / per, pic.height / per);
  }
}

/**
 * Blits (or, without a picture, paints) `paint` for the box `w` × `h` at (x, y), as drawBox does a square: one picture
 * made at the size it lands (the box × the context's device scale, in whole device px), blitted unscaled with its
 * top-left on a device pixel. `paint` paints in the box's own units, its top-left at the origin, and stays inside it.
 * The mini-games' backdrops and the shapes they keep (softGameArt.ts) are drawn through it.
 */
export function drawRectPicture(ctx: G, key: string, x: number, y: number, w: number, h: number, paint: (g: G) => void, density: number): void {
  const t = transformOf(ctx);
  const k = deviceScale(t, density);
  const pw = Math.max(1, Math.round(w * k)), ph = Math.max(1, Math.round(h * k));
  const pic = rectPicture(key, w, h, k, paint);
  if (!pic) {
    ctx.save();
    ctx.translate(x, y);
    paint(ctx);
    ctx.restore();
    return;
  }
  const [sx, sy] = snap(t, x, y, k);
  ctx.drawImage(pic, sx, sy, pw / k, ph / k);
}

/** The cache key (at density 1) and device size of rectPicture's picture for the box `w` × `h` at `k` device px per unit. */
export function rectPictureKey(key: string, w: number, h: number, k: number): { key: string; pw: number; ph: number } {
  const pw = Math.max(1, Math.round(w * k)), ph = Math.max(1, Math.round(h * k));
  return { key: `${key}:${pw}x${ph}`, pw, ph };
}

/**
 * The picture drawRectPicture blits for the box `w` × `h` at `k` device px per unit (made now if it is not kept):
 * round(w × k) × round(h × k) device px, `paint` scaled to fill it. Undefined when no picture can be made.
 */
export function rectPicture(key: string, w: number, h: number, k: number, paint: (g: G) => void): HTMLCanvasElement | undefined {
  const { key: full, pw, ph } = rectPictureKey(key, w, h, k);
  return picture(full, pw, ph, (g) => {
    g.scale(pw / w, ph / h);
    paint(g);
  }, 1);
}

/**
 * Draws a pet with soft art in the square `size` at (x, y), in the context's units, feet on the square's bottom edge;
 * mirrored when `flip`. False (and nothing drawn) when the species has no soft art. The picture is made for the size it
 * lands at: `size` × the context's scale × the canvas density, in whole device px. On a canvas the context's transform
 * already holds its density, so `density` (by default the density of the canvas drawn on) is used only when the context
 * cannot report its transform. `formId` names the form whose `p.tones` these are.
 */
export function drawSoftPet(
  ctx: G, speciesKey: string, p: PetPaint, formId: number, x: number, y: number, size: number, flip = false, density: number = canvasDensityOf(ctx),
): boolean {
  const species = speciesFor(speciesKey);
  if (!species) return false;
  const frame = frameOf(p.frame), pattern = patternOf(p.pattern);
  const key = `pet:${speciesKey}:${p.stage}:${frame}:${pattern}:${formId}:${tonesKey(p.tones)}`;
  drawBox(ctx, key, x, y, size, (g) => species.paint(g, { ...p, frame, pattern }), { flip, density, margin: softPetMargin(p.stage) });
  return true;
}

/** The pet's shape (its `idle0`, no ground shadow) filled with one colour, in the square `size` at (x, y). False for no soft art. */
export function softPetSilhouette(
  ctx: G, speciesKey: string, stage: Stage, x: number, y: number, size: number, colour: string, density: number = canvasDensityOf(ctx),
): boolean {
  const species = speciesFor(speciesKey);
  if (!species) return false;
  const tones: PetTones = { dark: colour, main: colour, light: colour, accent: colour, eye: colour, shine: colour, pattern: colour, extra: colour };
  drawBox(ctx, `petsil:${speciesKey}:${stage}:${colour}`, x, y, size, (g) => {
    paintFlat(() => species.paint(g, { stage, frame: 'idle0', tones, pattern: 0 }));
  }, { density, margin: softPetMargin(stage) });
  return true;
}
