import {
  ASIDES, ENCOUNTERS, EXP_TRAIT_EFFECTS, FEARS, FEAR_LINES, FIND_LINES, FOODS, FOUND_LINES, HOME_LINES,
  HIDEOUT_PLACE_IDS, NOTE_LINES, PLACES, PLACE_TUNING, SEARCH_LINES, TRAITS, TRINKETS, TUNING, fillStory, getSpecies,
} from '../data';
import type { ExpTraitEffect, StatKey } from '../data';
import { hash32 } from './hash';
import { createRng } from './rng';
import { voice } from './speech';
import type { Expedition, ExpeditionStep, Pet, StepKind } from './types';

export interface ExpeditionInput { id: string; placeId: number; pet: Pet; startedAt: number; seed: number; canFindEgg: boolean }

export interface RawStep { kind: StepKind; text: string }

// Lookups go by id, never by index (ids start at 1, foods at 0), and a missing id is a bug, so they throw.
export function need<T>(found: T | undefined, what: string, id: number | string): T {
  if (found === undefined) throw new Error(`unknown ${what} ${id}`);
  return found;
}
export const placeOrThrow = (id: number) => need(PLACES.find((p) => p.id === id), 'place', id);
export const foodName = (id: number): string => need(FOODS.find((f) => f.id === id), 'food', id).name;
export const traitOf = (id: number) => need(TRAITS.find((t) => t.id === id), 'trait', id);
export const fearOf = (pet: Pet) => need(FEARS.find((f) => f.id === pet.genes.fear), 'fear', pet.genes.fear);
export const trinketName = (id: number): string => need(TRINKETS.find((t) => t.id === id), 'trinket', id).name;
export const speciesName = (id: number): string => need(getSpecies(id), 'species', id).name;

/** Spreads the non-home steps evenly across the trip and ends with `home` at exactly `duration`. */
export function schedule(raw: readonly RawStep[], home: RawStep, duration: number): ExpeditionStep[] {
  const k = raw.length;
  const steps = raw.map((s, i): ExpeditionStep => ({ at: Math.round((duration * (i + 1)) / (k + 1)), ...s }));
  steps.push({ at: duration, ...home });
  return steps;
}

export function mergeEffects(pet: Pet): { effects: ExpTraitEffect[]; bonus: (stat: StatKey) => number } {
  const effects = pet.genes.traits.flatMap((id) => {
    const e = EXP_TRAIT_EFFECTS[traitOf(id).key];
    return e ? [e] : [];
  });
  const bonus = (stat: StatKey): number =>
    effects.reduce((sum, e) => (e.statBonus && (e.statBonus.stat === 'all' || e.statBonus.stat === stat) ? sum + e.statBonus.amount : sum), 0);
  return { effects, bonus };
}

export function resolveExpedition(input: ExpeditionInput): Expedition {
  const { id, placeId, pet, startedAt, seed, canFindEgg } = input;
  const place = placeOrThrow(placeId);
  const tuning = PLACE_TUNING[place.key];
  const rng = createRng(seed);
  const fear = fearOf(pet);
  const { effects, bonus } = mergeEffects(pet);
  const fearImmune = effects.some((e) => e.fearImmune);
  const n = Math.max(1, tuning.encounters + (effects.some((e) => e.extraEncounter) ? 1 : 0) - (effects.some((e) => e.fewerEncounters) ? 1 : 0));
  const winFood = effects.some((e) => e.extraFood) ? 2 : 1;

  const base = { name: pet.name, place: place.name, fear: fear.name };
  const raw: RawStep[] = [];
  const foods: Record<number, number> = {};
  let fearHit = false;
  const addFood = (foodId: number, count: number): void => { foods[foodId] = (foods[foodId] ?? 0) + count; };

  for (let i = 0; i < n; i++) {
    const enc = rng.pick(ENCOUNTERS[place.key]);
    if (enc.fearKey === fear.key && !fearImmune) {
      raw.push({ kind: 'fear', text: fillStory(need(FEAR_LINES[fear.key], 'fear line', fear.key), base) });
      fearHit = true;
      break;
    }
    const score = pet.stats[enc.stat] + bonus(enc.stat) + rng.range(0, TUNING.expStatRoll);
    if (score >= tuning.difficulty) {
      const foodId = rng.weighted(tuning.foods);
      addFood(foodId, winFood);
      raw.push({ kind: 'win', text: fillStory(enc.win, base) });
    } else {
      raw.push({ kind: 'lose', text: fillStory(enc.lose, base) });
    }
    if (rng.chance(TUNING.expAsideChance)) {
      const tid = rng.pick(pet.genes.traits);
      const trait = traitOf(tid);
      const line = ASIDES[trait.key]; // non-rollable traits have no aside
      if (line) raw.push({ kind: 'aside', text: fillStory(line, { ...base, trait: trait.name }) });
    }
  }

  const loot: Expedition['loot'] = { foods };
  if (!fearHit) {
    if (Object.keys(foods).length === 0) {
      const foodId = rng.weighted(tuning.foods);
      addFood(foodId, 1);
      raw.push({ kind: 'find', text: fillStory(rng.pick(FIND_LINES.consolation), { ...base, food: foodName(foodId) }) });
    }
    if (canFindEgg && rng.chance(tuning.eggChance)) {
      const speciesId = rng.weighted(tuning.eggs);
      loot.eggSpeciesId = speciesId;
      raw.push({ kind: 'find', text: fillStory(rng.pick(FIND_LINES.egg), { ...base, species: speciesName(speciesId) }) });
    }
    if (rng.chance(tuning.trinketChance)) {
      const trinketId = rng.pick(place.trinkets);
      loot.trinketId = trinketId;
      raw.push({ kind: 'find', text: fillStory(rng.pick(FIND_LINES.trinket), { ...base, trinket: trinketName(trinketId) }) });
    }
  }

  const duration = Math.round((tuning.durationMs * (fearHit ? TUNING.expFearReturnFrac : 1)) / 1000) * 1000;
  const home: RawStep = { kind: 'home', text: fillStory(rng.pick(fearHit ? HOME_LINES.early : HOME_LINES.normal), base) };
  return {
    id, kind: 'explore', placeId, startedAt, endsAt: startedAt + duration, seed,
    steps: schedule(raw, home, duration), loot, fearHit,
  };
}

export function resolveSearch(input: Omit<ExpeditionInput, 'canFindEgg'>): Expedition {
  const { id, placeId, pet, startedAt, seed } = input;
  const place = placeOrThrow(placeId);
  const rng = createRng(seed);
  const duration = TUNING.searchMs;
  const base = { name: pet.name, place: place.name, fear: fearOf(pet).name, trait: traitOf(rng.pick(pet.genes.traits)).name };
  const pool = [...SEARCH_LINES];
  const raw: RawStep[] = [];
  for (let i = 0; i < 3; i++) {
    const line = pool.splice(rng.int(pool.length), 1)[0]!;
    raw.push({ kind: 'search', text: fillStory(line, base) });
  }
  const home: RawStep = { kind: 'home', text: fillStory(rng.pick(FOUND_LINES), base) };
  return {
    id, kind: 'search', placeId, startedAt, endsAt: startedAt + duration, seed,
    steps: schedule(raw, home, duration), loot: { foods: {} }, fearHit: false,
  };
}

export function hideoutOf(pet: Pet, ranAwayAt: number): number {
  return HIDEOUT_PLACE_IDS[hash32('hideout', pet.id, ranAwayAt) % HIDEOUT_PLACE_IDS.length]!;
}

export function runawayNote(pet: Pet, ranAwayAt: number): { text: string; placeId: number } {
  const placeId = hideoutOf(pet, ranAwayAt);
  const place = placeOrThrow(placeId);
  const rng = createRng(hash32('note', pet.id, ranAwayAt));
  const line = rng.pick(NOTE_LINES);
  const trinket = trinketName(rng.pick(place.trinkets));
  // Story placeholders first, then the pet's voice (PF3).
  const filled = fillStory(line, {
    name: pet.name, place: place.name, fear: fearOf(pet).name, food: foodName(pet.genes.favFood), trinket,
  });
  return { text: voice(pet, filled, rng), placeId };
}

/** Steps reached by `now`, never past the trip's end, which a scare can bring forward (v0.7.0). */
export function revealedSteps(exp: Expedition, now: number): ExpeditionStep[] {
  if (now < exp.startedAt) return [];
  const upTo = Math.min(now, exp.endsAt) - exp.startedAt;
  return exp.steps.filter((s) => s.at <= upTo);
}

export function timeLeft(exp: Expedition, now: number): number {
  return Math.min(Math.max(0, exp.endsAt - now), exp.endsAt - exp.startedAt);
}
