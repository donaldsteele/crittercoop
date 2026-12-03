import {
  BASIC_FOOD_ID, FEARS, FOODS, GAMES, HABITS, NAME_SUGGESTIONS, QUIRKS, SPEECH_STYLES, TRAITS, TUNING, findRecipe, getSpecies,
} from '../data';
import type { SpeciesDef } from '../data';
import { createRng } from './rng';
import type { Rng } from './rng';
import type { Egg, Genes, Origin, ParentRef, Pet, PetId, Size, Stats } from './types';

export function shortIdOf(id: PetId): string {
  return id.slice(0, 8);
}

export function suggestName(rng: Rng): string {
  return rng.pick(NAME_SUGGESTIONS);
}

const SIZES: readonly (readonly [Size, number])[] = [['small', 25], ['normal', 50], ['chonky', 25]];
const ROLLABLE_TRAITS = TRAITS.filter((t) => t.rollable);
const ROLLABLE_TRAIT_IDS = new Set(ROLLABLE_TRAITS.map((t) => t.id));
const NON_BASIC_FOODS = FOODS.filter((f) => !f.basic && f.id !== BASIC_FOOD_ID);

function speciesOrThrow(id: number): SpeciesDef {
  const sp = getSpecies(id);
  if (!sp) throw new Error(`unknown species ${id}`);
  return sp;
}

function pickTwoDistinct(rng: Rng, defs: readonly { id: number }[]): [number, number] {
  const first = rng.pick(defs).id;
  let second = rng.pick(defs).id;
  while (second === first) second = rng.pick(defs).id;
  return [first, second];
}

function rollNormalForm(rng: Rng, sp: SpeciesDef): number {
  return rng.pick(sp.forms.filter((f) => !f.rare)).id;
}

function rollRareForm(rng: Rng, sp: SpeciesDef): number {
  return rng.pick(sp.forms.filter((f) => f.rare)).id;
}

function rollPattern(rng: Rng, sp: SpeciesDef): number {
  const others = sp.patterns.filter((p) => p.key !== 'none').length;
  const each = others > 0 ? 70 / others : 0;
  return rng.weighted(sp.patterns.map((p) => [p.id, p.key === 'none' ? 30 : each] as const));
}

function rollStats(rng: Rng): Stats {
  return { brawn: rng.range(10, 40), speed: rng.range(10, 40), wits: rng.range(10, 40), charm: rng.range(10, 40) };
}

type Personality = Pick<Genes, 'traits' | 'favFood' | 'hatedFood' | 'favGame' | 'fear' | 'habit' | 'speech' | 'quirk'>;
type Tastes = Pick<Genes, 'favFood' | 'hatedFood' | 'favGame' | 'fear' | 'habit' | 'speech'>;

/**
 * Foods, game, fear, habit and speech for a two-parent child: always fresh. `rollPersonality` is
 * left as it was (it draws foods before traits), because one-parent and fresh pets depend on its order.
 */
function rollTastes(rng: Rng): Tastes {
  const [favFood, hatedFood] = pickTwoDistinct(rng, NON_BASIC_FOODS);
  return {
    favFood,
    hatedFood,
    favGame: rng.pick(GAMES).id,
    fear: rng.pick(FEARS).id,
    habit: rng.pick(HABITS).id,
    speech: rng.pick(SPEECH_STYLES).id,
  };
}

function rollPersonality(rng: Rng): Personality {
  const [favFood, hatedFood] = pickTwoDistinct(rng, NON_BASIC_FOODS);
  return {
    traits: pickTwoDistinct(rng, ROLLABLE_TRAITS),
    favFood,
    hatedFood,
    favGame: rng.pick(GAMES).id,
    fear: rng.pick(FEARS).id,
    habit: rng.pick(HABITS).id,
    speech: rng.pick(SPEECH_STYLES).id,
    quirk: rng.pick(QUIRKS).id,
  };
}

function newborn(
  a: { id: PetId; seed: number; now: number; origin: Origin; name: string; lineage: ParentRef[] },
  genes: Genes,
  stats: Stats,
): Pet {
  return {
    id: a.id, name: a.name, seed: a.seed, genes, stats, stage: 'baby',
    bornAt: a.now, coopAgeMs: 0, careScore: 0, origin: a.origin, lineage: a.lineage,
  };
}

export function rollPet(a: {
  id: PetId; speciesId: number; seed: number; now: number;
  origin: Origin; name?: string; lineage?: ParentRef[];
}): Pet {
  const sp = speciesOrThrow(a.speciesId);
  const rng = createRng(a.seed);
  const formId = rng.chance(TUNING.rareChance) ? rollRareForm(rng, sp) : rollNormalForm(rng, sp);
  const patternId = rollPattern(rng, sp);
  const size = rng.weighted(SIZES);
  const stats = rollStats(rng);
  const genes: Genes = { speciesId: a.speciesId, formId, patternId, size, ...rollPersonality(rng) };
  const name = a.name ?? suggestName(rng);
  return newborn({ id: a.id, seed: a.seed, now: a.now, origin: a.origin, name, lineage: a.lineage ?? [] }, genes, stats);
}

/**
 * The species a combine lays: the hybrid if the pair is a secret recipe (either order),
 * otherwise either parent's species, evenly. Draws nothing from `rng` for a recipe.
 */
export function combineSpecies(a: number, b: number, rng: Rng): { speciesId: number; recipeId?: number } {
  const recipe = findRecipe(a, b);
  if (recipe) return { speciesId: recipe.hybrid, recipeId: recipe.id };
  return { speciesId: rng.int(2) === 0 ? a : b };
}

/** 40% the first value, 40% the second, 20% a fresh roll. */
function eitherOrFresh<T>(rng: Rng, first: T, second: T, fresh: () => T): T {
  const which = rng.weighted([[0, 40], [1, 40], [2, 20]] as const);
  return which === 0 ? first : which === 1 ? second : fresh();
}

/** A fresh rollable trait that is not `taken`. */
function freshTrait(rng: Rng, taken: number | undefined): number {
  let id = rng.pick(ROLLABLE_TRAITS).id;
  while (id === taken) id = rng.pick(ROLLABLE_TRAITS).id;
  return id;
}

/**
 * Two distinct rollable traits. Each slot takes a parent's rollable trait (not yet chosen) with
 * `blendTraitInherit`, otherwise, or when no such trait is left, a fresh one. So drift traits
 * (rollable: false) are never inherited, and parents holding only drift traits give fresh ones.
 */
function blendTraits(rng: Rng, g0: Genes, g1: Genes): [number, number] {
  const pool = [...new Set([...g0.traits, ...g1.traits])].filter((id) => ROLLABLE_TRAIT_IDS.has(id));
  const slot = (taken: number | undefined): number => {
    const inherit = rng.chance(TUNING.blendTraitInherit);
    const left = pool.filter((id) => id !== taken);
    return inherit && left.length > 0 ? rng.pick(left) : freshTrait(rng, taken);
  };
  const first = slot(undefined);
  return [first, slot(first)];
}

/**
 * A child of exactly two parents (Calls table, "Two-parent inheritance"). The species is the egg's.
 * Draws from `createRng(egg.hatchSeed)` in this order: rare, form, pattern, size, trait 1, trait 2,
 * quirk, stats, the other personality genes (foods, game, fear, habit, speech), name.
 */
export function rollBlend(a: { id: PetId; egg: Egg; now: number }): Pet {
  const { egg } = a;
  const [p0, p1] = egg.parents;
  if (egg.parents.length !== 2 || !p0 || !p1) throw new Error(`rollBlend needs two parents, got ${egg.parents.length}`);
  const sp = speciesOrThrow(egg.speciesId);
  const rng = createRng(egg.hatchSeed);
  const g0 = p0.genes;
  const g1 = p1.genes;
  const pickParent = (): Genes => (rng.int(2) === 0 ? g0 : g1);

  // Rare: the base chance, doubled when both parents are the child's species. A parent's rarity never counts.
  const same = g0.speciesId === egg.speciesId && g1.speciesId === egg.speciesId;
  let formId: number;
  if (rng.chance(TUNING.rareChance * (same ? TUNING.sameSpeciesRareMul : 1))) {
    formId = rollRareForm(rng, sp);
  } else {
    const wanted = pickParent().formId;
    const inherit = rng.chance(TUNING.blendFormInherit);
    const normal = sp.forms.find((f) => f.id === wanted && !f.rare);
    formId = inherit && normal ? normal.id : rollNormalForm(rng, sp);
  }

  const wantedPattern = pickParent().patternId;
  const inheritPattern = rng.chance(TUNING.blendPatternInherit);
  const patternId = inheritPattern && sp.patterns.some((p) => p.id === wantedPattern) ? wantedPattern : rollPattern(rng, sp);

  const size = eitherOrFresh(rng, g0.size, g1.size, () => rng.weighted(SIZES));
  const traits = blendTraits(rng, g0, g1);
  const quirk = eitherOrFresh(rng, g0.quirk, g1.quirk, () => rng.pick(QUIRKS).id);
  const stats = rollStats(rng);
  const genes: Genes = { speciesId: egg.speciesId, formId, patternId, size, traits, ...rollTastes(rng), quirk };
  const name = suggestName(rng);
  return newborn(
    { id: a.id, seed: egg.hatchSeed, now: a.now, origin: egg.origin, name, lineage: [p0.ref, p1.ref] },
    genes,
    stats,
  );
}

/** Exactly two parents blend (`rollBlend`); none rolls fresh; one, or any other count, inherits from the first. */
export function rollChild(a: { id: PetId; egg: Egg; now: number }): Pet {
  const { egg } = a;
  if (egg.parents.length === 2) return rollBlend(a);
  const parent = egg.parents[0];
  if (!parent) {
    return rollPet({ id: a.id, speciesId: egg.speciesId, seed: egg.hatchSeed, now: a.now, origin: egg.origin });
  }
  const sp = speciesOrThrow(egg.speciesId);
  const rng = createRng(egg.hatchSeed);
  const pg = parent.genes;

  let formId: number;
  if (rng.chance(TUNING.rareChance)) {
    formId = rollRareForm(rng, sp);
  } else {
    const parentForm = sp.forms.find((f) => f.id === pg.formId);
    const inherit = rng.chance(0.7);
    formId = inherit && parentForm && !parentForm.rare ? parentForm.id : rollNormalForm(rng, sp);
  }
  const patternId = rng.chance(0.6) ? pg.patternId : rollPattern(rng, sp);
  const size = rng.chance(0.5) ? pg.size : rng.weighted(SIZES);
  const stats = rollStats(rng);
  const genes: Genes = { speciesId: egg.speciesId, formId, patternId, size, ...rollPersonality(rng) };
  const name = suggestName(rng);
  return newborn(
    { id: a.id, seed: egg.hatchSeed, now: a.now, origin: egg.origin, name, lineage: egg.parents.map((p) => p.ref) },
    genes,
    stats,
  );
}
