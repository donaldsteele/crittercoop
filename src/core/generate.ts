import {
  BASIC_FOOD_ID, FEARS, FOODS, GAMES, HABITS, NAME_SUGGESTIONS, QUIRKS, SPEECH_STYLES, TRAITS, TUNING, getSpecies,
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

export function rollChild(a: { id: PetId; egg: Egg; now: number }): Pet {
  const { egg } = a;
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
