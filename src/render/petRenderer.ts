import { PALETTE, SPECIES, getSpecies } from '../data';
import type { FormDef, PatternDef, SpeciesDef } from '../data';
import type { Egg, Pet, PetEntry, Size, Stage } from '../core/types';
import { ADULT_ART_SIZE, ADULT_SIZE, ART_SCALE, BABY_ART_SIZE, BABY_SIZE, EGG_ART_SIZE, EGG_FRAME_ORDER, FRAME_ORDER, SHEET_FRAME_ORDER, loadSpriteSheet, maskPixels } from './sprites';
import type { EggFrameKey, FrameKey, IndexedSprite } from './sprites';
import { paintFrame, paintSilhouette } from './recolor';
import { ART_PENDING } from './artPending';
import { OVERLAY_HOME, poseFor } from './habits';
import { drawOverlay, preloadOverlays } from './overlays';
import { preloadExpeditionArt } from './expeditionArt';
import { preloadGameArt } from './gameArt';
import { drawHat, preloadHats } from './hats';
import { preloadDecorArt } from './decorArt';
import { preloadWorldArt } from './worldArt';
import { preloadKeeperArt } from './keeperArt';

const sheets = new Map<string, IndexedSprite>();
const painted = new Map<string, HTMLCanvasElement>(); // species:stage:frame:form:pattern (eggs: sheet:frame:species)

/** A painted frame's side in layout px: every sheet is drawn at ART_SCALE art px per layout px. */
const side = (img: HTMLCanvasElement): number => img.width / ART_SCALE;

/** Adult overlays (hearts, zzz, sparkles) sit this much further out, since the adult art is 24 px, not 16. */
export const ADULT_OVERLAY_SCALE = 1.5;

/**
 * Species with an adult sheet in public/sprites/ (art.test pins this to the drawn sheets). Only these
 * are fetched, so a species still waiting for its art makes no request that would fail offline.
 */
export const ADULT_ART: readonly string[] = ['fox', 'owl', 'axolotl', 'dragon', 'slime', 'mossling', 'red-panda', 'hedgehog', 'penguin', 'phoenix', 'jackalope', 'griffin', 'emberfox', 'wyrmlotl', 'thistlehog', 'hootalope', 'puddleguin', 'rustgriff', 'sunjelly', 'bogalotl'];

export { ART_PENDING };

/**
 * Species with their own egg sheet (/sprites/<key>-egg.png, same frames as egg.png): every hybrid whose art
 * has landed (spec 5.9). Every other egg, or one whose sheet fails to load, uses the shared egg.
 */
export const EGG_ART: readonly string[] = SPECIES.filter((s) => s.kind === 'hybrid' && !ART_PENDING.has(s.key)).map((s) => s.key);

const adultSheetKey = (speciesKey: string) => `${speciesKey}-adult`;
const eggSheetKey = (speciesKey: string) => `${speciesKey}-egg`;

/** True once the species' adult sheet has loaded; without it an adult is drawn with its baby art. */
export function hasAdultArt(speciesKey: string): boolean {
  return sheets.has(adultSheetKey(speciesKey));
}

/** The stage whose art is drawn: an adult falls back to the baby art when its sheet is missing. */
function artStage(pet: Pet, species: SpeciesDef): Stage {
  return pet.stage === 'adult' && hasAdultArt(species.key) ? 'adult' : 'baby';
}

/** True when the pet is drawn with its 24 px adult art (an adult whose sheet has loaded). */
export function drawsAdultArt(pet: Pet): boolean {
  const species = getSpecies(pet.genes.speciesId);
  return species !== undefined && artStage(pet, species) === 'adult';
}

/** Drawn width and height in canvas px: (24 for adult art, else 16) × the size scale. */
export function spriteSize(pet: Pet, base: number): number {
  return (drawsAdultArt(pet) ? ADULT_SIZE : BABY_SIZE) * sizeScale(pet.genes.size, base);
}

export function sizeScale(size: Size, base: number): number {
  const s = size === 'small' ? base - 1 : size === 'chonky' ? base + 1 : base;
  return Math.max(1, s);
}

export async function preloadSprites(): Promise<void> {
  await Promise.all([
    // Pending species are not requested; a Baby sheet that still fails to load is skipped, not fatal.
    ...SPECIES.filter((s) => !ART_PENDING.has(s.key)).map((s) => loadSpriteSheet(`/sprites/${s.key}.png`, BABY_ART_SIZE, BABY_ART_SIZE)
      .then((b) => { sheets.set(s.key, b); }, () => undefined)),
    // A species whose adult sheet is missing or fails to load just keeps its baby art.
    ...ADULT_ART.filter((key) => !ART_PENDING.has(key)).map((key) => loadSpriteSheet(`/sprites/${key}-adult.png`, ADULT_ART_SIZE, ADULT_ART_SIZE)
      .then((a) => { sheets.set(adultSheetKey(key), a); }, () => undefined)),
    loadSpriteSheet('/sprites/egg.png', EGG_ART_SIZE, EGG_ART_SIZE).then((e) => { sheets.set('egg', e); }),
    // A hybrid whose own egg fails to load is drawn with the shared egg.
    ...EGG_ART.map((key) => loadSpriteSheet(`/sprites/${key}-egg.png`, EGG_ART_SIZE, EGG_ART_SIZE)
      .then((e) => { sheets.set(eggSheetKey(key), e); }, () => undefined)),
    preloadOverlays(),
    preloadExpeditionArt(),
    preloadGameArt(),
    preloadHats(),
    preloadDecorArt(),
    preloadWorldArt(),
    preloadKeeperArt(),
  ]);
}

function pick(species: SpeciesDef, formId: number, patternId: number): { form: FormDef; pattern: PatternDef } {
  return {
    form: species.forms.find((f) => f.id === formId) ?? species.forms[0]!,
    pattern: species.patterns.find((p) => p.id === patternId) ?? species.patterns[0]!,
  };
}

/**
 * The sheet, frame index and pattern for one pet frame. Babies and adults both take their pattern from the sheet's
 * mask frame (since v0.5.0); a PatternDef's own pixels are on the retired 16×16 baby art and are no longer drawn.
 */
function petArt(species: SpeciesDef, stage: Stage, frame: FrameKey, pattern: PatternDef): { sheetKey: string; index: number; pattern: PatternDef } {
  const sheetKey = stage === 'baby' ? species.key : adultSheetKey(species.key);
  const sheet = sheets.get(sheetKey);
  const mask = SHEET_FRAME_ORDER.indexOf(`pattern${pattern.id}` as (typeof SHEET_FRAME_ORDER)[number]);
  const pixels = mask < 0 || !sheet ? [] : maskPixels(sheet, mask); // patternId 0 (none) has no mask
  return { sheetKey, index: SHEET_FRAME_ORDER.indexOf(frame), pattern: { ...pattern, pixels } };
}

/** The painted canvas for one species frame, cached per species, stage, frame, form and pattern. */
function speciesFrame(species: SpeciesDef, stage: Stage, frame: FrameKey, formId: number, patternId: number): HTMLCanvasElement | null {
  const { form, pattern } = pick(species, formId, patternId);
  const key = `${species.key}:${stage}:${frame}:${form.id}:${pattern.id}`;
  if (painted.has(key)) return painted.get(key)!;
  const art = petArt(species, stage, frame, pattern);
  return cached(key, art.sheetKey, art.index, form, art.pattern);
}

/** The painted canvas for a pet frame. */
function petFrame(pet: Pet, species: SpeciesDef, frame: FrameKey): HTMLCanvasElement | null {
  return speciesFrame(species, artStage(pet, species), frame, pet.genes.formId, pet.genes.patternId);
}

function cached(key: string, sheetKey: string, frame: number, form: FormDef, pattern: PatternDef): HTMLCanvasElement | null {
  const sheet = sheets.get(sheetKey);
  if (!sheet || !sheet.frames[frame]) return null;
  let c = painted.get(key);
  if (!c) { c = paintFrame(sheet, frame, form, pattern); painted.set(key, c); }
  return c;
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
  const img = petFrame(entry.pet, species, pose.frame);
  if (!img) return;
  const s = sizeScale(genes.size, base);
  const px = bounds ? clampSpan(x + pose.dx * s, side(img) * s, bounds.left, bounds.right) : x + pose.dx * s;
  const py = y + pose.dy * s;
  const flip = pose.flip !== mirror;
  ctx.imageSmoothingEnabled = false;
  if (flip) {
    ctx.save();
    ctx.translate(px + side(img) * s, py);
    ctx.scale(-1, 1);
    ctx.drawImage(img, 0, 0, side(img) * s, side(img) * s);
    ctx.restore();
  } else {
    ctx.drawImage(img, px, py, side(img) * s, side(img) * s);
  }
  // the worn hat moves and flips with the sprite, and sits under the overlay
  if (entry.life.hat !== undefined) drawHat(ctx, entry.life.hat, species.key, artStage(entry.pet, species), pose.frame, px, py, s, flip);
  if (pose.overlay) {
    const k = artStage(entry.pet, species) === 'adult' ? ADULT_OVERLAY_SCALE : 1;
    const ox = Math.round((pose.overlayDx ?? OVERLAY_HOME.dx) * k);
    const oy = Math.round((pose.overlayDy ?? OVERLAY_HOME.dy) * k);
    const overlayX = bounds ? clampSpan(x + ox * s, 8 * s, bounds.overlayLeft, bounds.overlayRight) : x + ox * s;
    drawOverlay(ctx, pose.overlay, overlayX, y + oy * s, s);
  }
}

/**
 * Eggs use the species' form 1 colours and the pattern from role `extra`; frames: egg0, egg1, crack.
 * A hybrid with its own egg sheet (EGG_ART) is drawn from it, any other egg from the shared egg.png.
 */
export function drawEgg(ctx: CanvasRenderingContext2D, egg: Egg, x: number, y: number, base: number, tMs: number): void {
  const species = getSpecies(egg.speciesId);
  if (!species) return;
  const hatching = egg.incubating && egg.hatchAt !== undefined && egg.hatchAt - tMs < 60_000;
  const frame: EggFrameKey = hatching ? 'crack' : Math.floor(tMs / 600) % 2 === 0 ? 'egg0' : 'egg1';
  drawEggFrame(ctx, species, frame, x, y, base);
}

/** One egg frame in the species' form 1 colours, from its own egg sheet when loaded, else the shared egg. */
function drawEggFrame(ctx: CanvasRenderingContext2D, species: SpeciesDef, frame: EggFrameKey, x: number, y: number, base: number): void {
  const form = species.forms[0]!;
  // the egg sheet is indexed by role like pets; `extra` colour is used for its speckle pattern
  const eggForm: FormDef = { ...form, colors: { ...form.colors, pattern: form.colors.extra } };
  const sheetKey = sheets.has(eggSheetKey(species.key)) ? eggSheetKey(species.key) : 'egg';
  const img = cached(`${sheetKey}:${frame}:${species.key}`, sheetKey, EGG_FRAME_ORDER.indexOf(frame), eggForm, species.patterns[0]!);
  if (!img) return;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, x, y, side(img) * base, side(img) * base);
}

/**
 * A still `idle0` frame with no pose, habit or overlay: for pets resting in the Meadow. It wears its hat unless
 * `opts.hat` is false (the family tree, whose canvas is exactly sprite-sized).
 */
export function drawPetStill(ctx: CanvasRenderingContext2D, entry: PetEntry, x: number, y: number, base: number, opts?: { hat?: boolean }): void {
  const { genes } = entry.pet;
  const species = getSpecies(genes.speciesId);
  if (!species) return;
  const img = petFrame(entry.pet, species, 'idle0');
  if (!img) return;
  const s = sizeScale(genes.size, base);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, x, y, side(img) * s, side(img) * s);
  if (entry.life.hat !== undefined && opts?.hat !== false) drawHat(ctx, entry.life.hat, species.key, artStage(entry.pet, species), 'idle0', x, y, s, false);
}

/** The colour of every Journal silhouette: dusk. */
export const SILHOUETTE_COLOR: string = PALETTE[14]!;

/**
 * A species at rest for the Journal: `idle0`, form 1, no pattern. An adult without adult art is drawn with its
 * baby frame. An unknown species draws nothing.
 */
export function drawSpeciesStill(ctx: CanvasRenderingContext2D, speciesId: number, stage: Stage, x: number, y: number, base: number): void {
  const species = getSpecies(speciesId);
  if (!species) return;
  const img = speciesFrame(species, stage === 'adult' && hasAdultArt(species.key) ? 'adult' : 'baby', 'idle0', 1, 0);
  if (!img) return;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, x, y, side(img) * base, side(img) * base);
}

/** A species' egg (`egg0`), coloured as drawEgg colours it. An unknown species draws nothing. */
export function drawSpeciesEgg(ctx: CanvasRenderingContext2D, speciesId: number, x: number, y: number, base: number): void {
  const species = getSpecies(speciesId);
  if (species) drawEggFrame(ctx, species, 'egg0', x, y, base);
}

function silhouette(key: string, sheetKey: string, frame: number): HTMLCanvasElement | null {
  const sheet = sheets.get(sheetKey);
  if (!sheet || !sheet.frames[frame]) return null;
  const id = `sil:${key}`;
  let c = painted.get(id);
  if (!c) { c = paintSilhouette(sheet, frame, SILHOUETTE_COLOR); painted.set(id, c); }
  return c;
}

/**
 * A flat dusk silhouette for an undiscovered entry: a species' baby `idle0`, or the shared egg's `egg0` for 'egg',
 * an unknown species, or a species whose baby sheet failed to load (never a blank tile).
 */
export function drawSilhouette(ctx: CanvasRenderingContext2D, of: number | 'egg', x: number, y: number, base: number): void {
  const species = of === 'egg' ? undefined : getSpecies(of);
  const img = (species && silhouette(species.key, species.key, FRAME_ORDER.indexOf('idle0')))
    || silhouette('egg', 'egg', EGG_FRAME_ORDER.indexOf('egg0'));
  if (!img) return;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, x, y, side(img) * base, side(img) * base);
}
