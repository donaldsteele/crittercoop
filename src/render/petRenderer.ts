import { PALETTE, getSpecies } from '../data';
import type { FormDef, SpeciesDef } from '../data';
import type { Egg, Pet, PetEntry, Size, Stage } from '../core/types';
import { ADULT_SIZE, BABY_SIZE, EGG_SIZE } from './sprites';
import type { EggFrameKey, FrameKey } from './sprites';
import { OVERLAY_HOME, poseFor } from './habits';
import { drawOverlay, preloadOverlays } from './overlays';
import { preloadExpeditionArt } from './expeditionArt';
import { preloadGameArt } from './gameArt';
import { drawHat } from './hats';
import { petTones, type PetPaint, type PetTones } from './soft/softPet';
import { drawSoftPet, softPetSilhouette } from './soft/softPetDraw';
import { drawSoftEgg, softEggSilhouette } from './soft/softEgg';

// Pets, their eggs and their hats are drawn in the soft style (soft art, phase 2: src/render/soft/), from no sheet. The
// sheets still loaded here are the phase 3 pixel art drawn over and beside them: overlays, expedition icons, game art.

/** Adult overlays (hearts, zzz, sparkles) sit this much further out, since the adult art is 24 px, not 16. */
export const ADULT_OVERLAY_SCALE = 1.5;

/** A box's side in layout px for a stage's art. */
const stageSide = (stage: Stage): number => (stage === 'adult' ? ADULT_SIZE : BABY_SIZE);

const tonesOf = new WeakMap<FormDef, PetTones>();
/** A form's soft-art colours, worked out once per form. */
function formTones(form: FormDef): PetTones {
  let t = tonesOf.get(form);
  if (!t) { t = petTones(form); tonesOf.set(form, t); }
  return t;
}

/**
 * Draws a species frame in its box at (x, y), `s` canvas px per layout px: the form's colours (an unknown form is the
 * first) and its pattern (an unknown id is none). False, with nothing drawn, for a species without soft art.
 */
function drawFrame(ctx: CanvasRenderingContext2D, species: SpeciesDef, stage: Stage, frame: FrameKey, formId: number, patternId: number, x: number, y: number, s: number, flip: boolean): boolean {
  const form = species.forms.find((f) => f.id === formId) ?? species.forms[0]!;
  const p = species.patterns.find((q) => q.id === patternId)?.id;
  const paint: PetPaint = { stage, frame, tones: formTones(form), pattern: p === 1 || p === 2 || p === 3 ? p : 0 };
  return drawSoftPet(ctx, species.key, paint, form.id, x, y, stageSide(stage) * s, flip);
}

/** True when the pet is drawn with its 24 px adult art: an adult of a known species. */
export function drawsAdultArt(pet: Pet): boolean {
  return pet.stage === 'adult' && getSpecies(pet.genes.speciesId) !== undefined;
}

/** Drawn width and height in canvas px: (24 for adult art, else 16) × the size scale. */
export function spriteSize(pet: Pet, base: number): number {
  return (drawsAdultArt(pet) ? ADULT_SIZE : BABY_SIZE) * sizeScale(pet.genes.size, base);
}

export function sizeScale(size: Size, base: number): number {
  const s = size === 'small' ? base - 1 : size === 'chonky' ? base + 1 : base;
  return Math.max(1, s);
}

/** Loads the pixel sheets drawn with pets: the overlays, the expedition icons and the game art. */
export async function preloadSprites(): Promise<void> {
  await Promise.all([preloadOverlays(), preloadExpeditionArt(), preloadGameArt()]);
}

/** Horizontal limits for drawPet, in the context's units: the sprite stays in [left, right], its overlay in [overlayLeft, overlayRight]. */
export interface PetBounds { left: number; right: number; overlayLeft: number; overlayRight: number }

/** The start of a span `w` wide placed at `x`, slid back inside [lo, hi] (to `lo` if it cannot fit). */
export function clampSpan(x: number, w: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(x, hi - w));
}

/**
 * Draw a pet with its pose, habit and overlay, its top-left at (x, y) before the habit moves it. With `bounds`,
 * a sway or fidget never carries the sprite out of [left, right], and the overlay stays in its own limits. With
 * `mirror` (a pet walking the other way in the yard), the sprite and its hat face the other way: a pose that flips
 * is unflipped.
 */
export function drawPet(
  ctx: CanvasRenderingContext2D, entry: PetEntry, x: number, y: number, base: number, tMs: number, reducedMotion: boolean, bounds?: PetBounds, mirror = false,
): void {
  const { genes } = entry.pet;
  const species = getSpecies(genes.speciesId);
  if (!species) return;
  const pose = poseFor(entry, tMs, reducedMotion);
  const stage = entry.pet.stage;
  const s = sizeScale(genes.size, base);
  const px = bounds ? clampSpan(x + pose.dx * s, stageSide(stage) * s, bounds.left, bounds.right) : x + pose.dx * s;
  const py = y + pose.dy * s;
  const flip = pose.flip !== mirror;
  // the overlay is pixel art, drawn crisp; a soft picture (the pet or its hat) blits unscaled either way
  ctx.imageSmoothingEnabled = false;
  if (!drawFrame(ctx, species, stage, pose.frame, genes.formId, genes.patternId, px, py, s, flip)) return;
  // the worn hat moves and flips with the sprite, and sits under the overlay
  if (entry.life.hat !== undefined) drawHat(ctx, entry.life.hat, species.key, stage, pose.frame, px, py, s, flip);
  if (pose.overlay) {
    const k = stage === 'adult' ? ADULT_OVERLAY_SCALE : 1;
    const ox = Math.round((pose.overlayDx ?? OVERLAY_HOME.dx) * k);
    const oy = Math.round((pose.overlayDy ?? OVERLAY_HOME.dy) * k);
    const overlayX = bounds ? clampSpan(x + ox * s, 8 * s, bounds.overlayLeft, bounds.overlayRight) : x + ox * s;
    drawOverlay(ctx, pose.overlay, overlayX, y + oy * s, s);
  }
}

/**
 * Eggs use the species' form 1 colours and the pattern from role `extra`; frames: egg0, egg1, crack. A hybrid hatches from
 * its own soft egg, any other species from the plain one.
 */
export function drawEgg(ctx: CanvasRenderingContext2D, egg: Egg, x: number, y: number, base: number, tMs: number): void {
  const species = getSpecies(egg.speciesId);
  if (!species) return;
  const hatching = egg.incubating && egg.hatchAt !== undefined && egg.hatchAt - tMs < 60_000;
  const frame: EggFrameKey = hatching ? 'crack' : Math.floor(tMs / 600) % 2 === 0 ? 'egg0' : 'egg1';
  drawEggFrame(ctx, species, frame, x, y, base);
}

/** A species' egg colours: its form 1, the `extra` colour as the pattern (the speckles), as a FormDef. */
export function eggFormOf(species: SpeciesDef): FormDef {
  const form = species.forms[0]!;
  return { ...form, colors: { ...form.colors, pattern: form.colors.extra } };
}

const eggTonesOf = new WeakMap<SpeciesDef, PetTones>();
/** A species' soft egg colours, worked out once per species. */
function eggTones(species: SpeciesDef): PetTones {
  let t = eggTonesOf.get(species);
  if (!t) { t = petTones(eggFormOf(species)); eggTonesOf.set(species, t); }
  return t;
}

/** One egg frame in the species' form 1 colours, in the square EGG_SIZE × base at (x, y): a hybrid's own soft egg, else the plain one. */
function drawEggFrame(ctx: CanvasRenderingContext2D, species: SpeciesDef, frame: EggFrameKey, x: number, y: number, base: number): void {
  drawSoftEgg(ctx, species.kind === 'hybrid' ? species.key : 'plain', frame, eggTones(species), x, y, EGG_SIZE * base);
}

/**
 * A still `idle0` frame with no pose, habit or overlay: for pets resting in the Meadow. It wears its hat unless
 * `opts.hat` is false (the family tree, whose canvas is exactly sprite-sized).
 */
export function drawPetStill(ctx: CanvasRenderingContext2D, entry: PetEntry, x: number, y: number, base: number, opts?: { hat?: boolean }): void {
  const { genes } = entry.pet;
  const species = getSpecies(genes.speciesId);
  if (!species) return;
  const s = sizeScale(genes.size, base);
  const stage = entry.pet.stage;
  ctx.imageSmoothingEnabled = false;
  if (!drawFrame(ctx, species, stage, 'idle0', genes.formId, genes.patternId, x, y, s, false)) return;
  if (entry.life.hat !== undefined && opts?.hat !== false) drawHat(ctx, entry.life.hat, species.key, stage, 'idle0', x, y, s, false);
}

/** The colour of every Journal silhouette: dusk. */
export const SILHOUETTE_COLOR: string = PALETTE[14]!;

/** A species at rest for the Journal: `idle0`, form 1, no pattern. An unknown species draws nothing. */
export function drawSpeciesStill(ctx: CanvasRenderingContext2D, speciesId: number, stage: Stage, x: number, y: number, base: number): void {
  const species = getSpecies(speciesId);
  if (!species) return;
  ctx.imageSmoothingEnabled = false;
  drawFrame(ctx, species, stage, 'idle0', 1, 0, x, y, base, false);
}

/** A species' egg (`egg0`), coloured as drawEgg colours it. An unknown species draws nothing. */
export function drawSpeciesEgg(ctx: CanvasRenderingContext2D, speciesId: number, x: number, y: number, base: number): void {
  const species = getSpecies(speciesId);
  if (species) drawEggFrame(ctx, species, 'egg0', x, y, base);
}

/**
 * A flat dusk silhouette for an undiscovered entry: a species' baby `idle0` shape, or the plain egg's shape for 'egg',
 * an unknown species or one without soft art (never blank).
 */
export function drawSilhouette(ctx: CanvasRenderingContext2D, of: number | 'egg', x: number, y: number, base: number): void {
  const species = of === 'egg' ? undefined : getSpecies(of);
  if (species && softPetSilhouette(ctx, species.key, 'baby', x, y, BABY_SIZE * base, SILHOUETTE_COLOR)) return;
  softEggSilhouette(ctx, x, y, EGG_SIZE * base, SILHOUETTE_COLOR);
}
