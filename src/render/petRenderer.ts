import { SPECIES, getSpecies } from '../data';
import type { FormDef, PatternDef, SpeciesDef } from '../data';
import type { Egg, PetEntry, Size } from '../core/types';
import { EGG_FRAME_ORDER, FRAME_ORDER, loadSpriteSheet } from './sprites';
import type { EggFrameKey, FrameKey, IndexedSprite } from './sprites';
import { paintFrame } from './recolor';
import { OVERLAY_HOME, poseFor } from './habits';
import { drawOverlay, preloadOverlays } from './overlays';
import { preloadExpeditionArt } from './expeditionArt';
import { preloadGameArt } from './gameArt';

const sheets = new Map<string, IndexedSprite>();
const painted = new Map<string, HTMLCanvasElement>(); // species:frame:form:pattern

export function sizeScale(size: Size, base: number): number {
  const s = size === 'small' ? base - 1 : size === 'chonky' ? base + 1 : base;
  return Math.max(1, s);
}

export async function preloadSprites(): Promise<void> {
  await Promise.all([
    ...SPECIES.map(async (s) => { sheets.set(s.key, await loadSpriteSheet(`/sprites/${s.key}.png`, 16, 16)); }),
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
  const { form, pattern } = pick(species, genes.formId, genes.patternId);
  const pose = poseFor(entry, tMs, reducedMotion);
  const frame: FrameKey = pose.frame;
  const img = cached(`${species.key}:${frame}:${form.id}:${pattern.id}`, species.key, FRAME_ORDER.indexOf(frame), form, pattern);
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
    drawOverlay(ctx, pose.overlay, x + (pose.overlayDx ?? OVERLAY_HOME.dx) * s, y + (pose.overlayDy ?? OVERLAY_HOME.dy) * s, s);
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
  const { form, pattern } = pick(species, genes.formId, genes.patternId);
  const img = cached(`${species.key}:idle0:${form.id}:${pattern.id}`, species.key, FRAME_ORDER.indexOf('idle0'), form, pattern);
  if (!img) return;
  const s = sizeScale(genes.size, base);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, x, y, img.width * s, img.height * s);
}
