import { SPECIES, getSpecies } from '../data';
import type { FormDef, PatternDef, SpeciesDef } from '../data';
import type { Egg, Pet, PetEntry, Size, Stage } from '../core/types';
import { ADULT_FRAME_ORDER, ADULT_SIZE, EGG_FRAME_ORDER, FRAME_ORDER, loadSpriteSheet, maskPixels } from './sprites';
import type { EggFrameKey, FrameKey, IndexedSprite } from './sprites';
import { paintFrame } from './recolor';
import { OVERLAY_HOME, poseFor } from './habits';
import { drawOverlay, preloadOverlays } from './overlays';
import { preloadExpeditionArt } from './expeditionArt';
import { preloadGameArt } from './gameArt';

const sheets = new Map<string, IndexedSprite>();
const painted = new Map<string, HTMLCanvasElement>(); // species:stage:frame:form:pattern (eggs: egg:frame:species)

/** Adult overlays (hearts, zzz, sparkles) sit this much further out, since the adult art is 24 px, not 16. */
export const ADULT_OVERLAY_SCALE = 1.5;

/**
 * Species with an adult sheet in public/sprites/ (art.test pins this to the drawn sheets). Only these
 * are fetched, so a species still waiting for its art makes no request that would fail offline.
 */
export const ADULT_ART: readonly string[] = ['fox', 'owl', 'axolotl', 'dragon', 'slime', 'mossling', 'red-panda', 'hedgehog', 'penguin', 'phoenix', 'jackalope', 'griffin'];

const adultSheetKey = (speciesKey: string) => `${speciesKey}-adult`;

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
  return (drawsAdultArt(pet) ? ADULT_SIZE : 16) * sizeScale(pet.genes.size, base);
}

export function sizeScale(size: Size, base: number): number {
  const s = size === 'small' ? base - 1 : size === 'chonky' ? base + 1 : base;
  return Math.max(1, s);
}

export async function preloadSprites(): Promise<void> {
  await Promise.all([
    ...SPECIES.map(async (s) => { sheets.set(s.key, await loadSpriteSheet(`/sprites/${s.key}.png`, 16, 16)); }),
    // A species whose adult sheet is missing or fails to load just keeps its baby art.
    ...ADULT_ART.map((key) => loadSpriteSheet(`/sprites/${key}-adult.png`, ADULT_SIZE, ADULT_SIZE)
      .then((a) => { sheets.set(adultSheetKey(key), a); }, () => undefined)),
    loadSpriteSheet('/sprites/egg.png', 16, 16).then((e) => { sheets.set('egg', e); }),
    preloadOverlays(),
    preloadExpeditionArt(),
    preloadGameArt(),
  ]);
}

function pick(species: SpeciesDef, formId: number, patternId: number): { form: FormDef; pattern: PatternDef } {
  return {
    form: species.forms.find((f) => f.id === formId) ?? species.forms[0]!,
    pattern: species.patterns.find((p) => p.id === patternId) ?? species.patterns[0]!,
  };
}

/** The sheet, frame index and pattern for one pet frame; adults take their pattern from the sheet's mask frame. */
function petArt(species: SpeciesDef, stage: Stage, frame: FrameKey, pattern: PatternDef): { sheetKey: string; index: number; pattern: PatternDef } {
  if (stage === 'baby') return { sheetKey: species.key, index: FRAME_ORDER.indexOf(frame), pattern };
  const sheetKey = adultSheetKey(species.key);
  const mask = ADULT_FRAME_ORDER.indexOf(`pattern${pattern.id}` as (typeof ADULT_FRAME_ORDER)[number]);
  const pixels = mask < 0 ? [] : maskPixels(sheets.get(sheetKey)!, mask); // patternId 0 (none) has no mask
  return { sheetKey, index: ADULT_FRAME_ORDER.indexOf(frame), pattern: { ...pattern, pixels } };
}

/** The painted canvas for a pet frame, cached per species, stage, frame, form and pattern. */
function petFrame(pet: Pet, species: SpeciesDef, frame: FrameKey): HTMLCanvasElement | null {
  const { form, pattern } = pick(species, pet.genes.formId, pet.genes.patternId);
  const stage = artStage(pet, species);
  const key = `${species.key}:${stage}:${frame}:${form.id}:${pattern.id}`;
  if (painted.has(key)) return painted.get(key)!;
  const art = petArt(species, stage, frame, pattern);
  return cached(key, art.sheetKey, art.index, form, art.pattern);
}

function cached(key: string, sheetKey: string, frame: number, form: FormDef, pattern: PatternDef): HTMLCanvasElement | null {
  const sheet = sheets.get(sheetKey);
  if (!sheet || !sheet.frames[frame]) return null;
  let c = painted.get(key);
  if (!c) { c = paintFrame(sheet, frame, form, pattern); painted.set(key, c); }
  return c;
}

export function drawPet(ctx: CanvasRenderingContext2D, entry: PetEntry, x: number, y: number, base: number, tMs: number, reducedMotion: boolean): void {
  const { genes } = entry.pet;
  const species = getSpecies(genes.speciesId);
  if (!species) return;
  const pose = poseFor(entry, tMs, reducedMotion);
  const img = petFrame(entry.pet, species, pose.frame);
  if (!img) return;
  const s = sizeScale(genes.size, base);
  const px = x + pose.dx * s;
  const py = y + pose.dy * s;
  ctx.imageSmoothingEnabled = false;
  if (pose.flip) {
    ctx.save();
    ctx.translate(px + img.width * s, py);
    ctx.scale(-1, 1);
    ctx.drawImage(img, 0, 0, img.width * s, img.height * s);
    ctx.restore();
  } else {
    ctx.drawImage(img, px, py, img.width * s, img.height * s);
  }
  if (pose.overlay) {
    const k = artStage(entry.pet, species) === 'adult' ? ADULT_OVERLAY_SCALE : 1;
    const ox = Math.round((pose.overlayDx ?? OVERLAY_HOME.dx) * k);
    const oy = Math.round((pose.overlayDy ?? OVERLAY_HOME.dy) * k);
    drawOverlay(ctx, pose.overlay, x + ox * s, y + oy * s, s);
  }
}

/** Eggs use the species' form 1 colours and the pattern from role `extra`; frames: egg0, egg1, crack. */
export function drawEgg(ctx: CanvasRenderingContext2D, egg: Egg, x: number, y: number, base: number, tMs: number): void {
  const species = getSpecies(egg.speciesId);
  if (!species) return;
  const form = species.forms[0]!;
  const hatching = egg.incubating && egg.hatchAt !== undefined && egg.hatchAt - tMs < 60_000;
  const frame: EggFrameKey = hatching ? 'crack' : Math.floor(tMs / 600) % 2 === 0 ? 'egg0' : 'egg1';
  // the egg sheet is indexed by role like pets; `extra` colour is used for its speckle pattern
  const eggForm: FormDef = { ...form, colors: { ...form.colors, pattern: form.colors.extra } };
  const img = cached(`egg:${frame}:${species.key}`, 'egg', EGG_FRAME_ORDER.indexOf(frame), eggForm, species.patterns[0]!);
  if (!img) return;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, x, y, img.width * base, img.height * base);
}

/** A still `idle0` frame with no pose, habit or overlay: for pets resting in the Meadow. */
export function drawPetStill(ctx: CanvasRenderingContext2D, entry: PetEntry, x: number, y: number, base: number): void {
  const { genes } = entry.pet;
  const species = getSpecies(genes.speciesId);
  if (!species) return;
  const img = petFrame(entry.pet, species, 'idle0');
  if (!img) return;
  const s = sizeScale(genes.size, base);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, x, y, img.width * s, img.height * s);
}
