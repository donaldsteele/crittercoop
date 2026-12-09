import { RECIPES, TUNING } from '../data';
import { DK } from '../data/diaryKinds';
import { incubatingCount, refOf, registerPet, withEntry } from './coop';
import { newEggId } from './env';
import type { Env } from './env';
import { withDiary } from './diary';
import { combineSpecies } from './generate';
import { hash32, hexToBytes } from './hash';
import { advance, readiness } from './needs';
import { createRng } from './rng';
import type { ActivityRefusal, CoopState, Egg, EggId, OpResult, PetEntry, PetId } from './types';

/** Why a pet can't combine: the shared activity check, then 'baby', then 'cooldown'. */
export type CombineRefusal = ActivityRefusal | 'baby' | 'cooldown';

export interface CombineResult {
  eggId: EggId; speciesId: number; recipeId?: number; firstFind: boolean; placed: 'incubator' | 'basket';
}

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });
const RECIPE_IDS = new Set(RECIPES.map((r) => r.id));

/**
 * Wall-clock ms until this pet may combine again. 0 if it never combined, if the clock now reads before its last
 * combine (a clock moved backwards counts as ready), or once the cooldown has passed.
 */
export function cooldownLeftMs(entry: PetEntry, now: number): number {
  const at = entry.life.combinedAt;
  if (at === undefined || now < at) return 0;
  return Math.max(0, at + TUNING.combineCooldownMs - now);
}

/** Whether a pet can combine at `now`. Checks run in order: `readiness`, then 'baby', then 'cooldown'. */
export function canCombine(entry: PetEntry | undefined, now: number): { ok: true } | { ok: false; reason: CombineRefusal } {
  const ready = readiness(entry, now, TUNING.combineMinEnergy);
  if (!ready.ok) return ready;
  if (entry!.pet.stage !== 'adult') return { ok: false, reason: 'baby' };
  if (cooldownLeftMs(entry!, now) > 0) return { ok: false, reason: 'cooldown' };
  return { ok: true };
}

/** A parent after paying for a combine at `now`: advanced, Energy spent, Fun gained, care counted, cooldown started. */
function paid(entry: PetEntry, now: number): PetEntry {
  const adv = advance(entry, now);
  const n = adv.life.needs;
  const needs = {
    ...n,
    energy: Math.max(0, n.energy - TUNING.combineEnergy),
    fun: Math.min(100, n.fun + TUNING.combineFun),
  };
  return { pet: adv.pet, life: { ...adv.life, needs, lastCareAt: now, combinedAt: now } };
}

/**
 * Two different adults lay one egg. `aId` is the pet the player started from; it is the egg's first parent.
 * Refusals change nothing and draw nothing from `env`: 'same-pet', then either pet's `CombineRefusal` (a first),
 * then 'basket-full'. On success the egg id, then the hatch seed, are drawn from `env`.
 */
export function combinePets(coop: CoopState, aId: PetId, bId: PetId, env: Env): OpResult<CombineResult> {
  if (aId === bId) return fail('same-pet');
  const now = env.now();
  for (const id of [aId, bId]) {
    const check = canCombine(coop.pets[id], now);
    if (!check.ok) return fail(check.reason);
  }
  if (coop.eggs.length >= TUNING.expEggCap) return fail('basket-full');

  const a = paid(coop.pets[aId]!, now);
  const b = paid(coop.pets[bId]!, now);

  const eggId = newEggId(env);
  const hatchSeed = env.randomU32() >>> 0;
  const { speciesId, recipeId } = combineSpecies(
    a.pet.genes.speciesId, b.pet.genes.speciesId, createRng(hash32('combine', hexToBytes(eggId))),
  );
  const incubating = incubatingCount(coop.eggs) < TUNING.incubatorSlots;
  const egg: Egg = {
    id: eggId,
    speciesId,
    parents: [{ genes: a.pet.genes, ref: refOf(a.pet) }, { genes: b.pet.genes, ref: refOf(b.pet) }],
    hatchSeed,
    origin: { coopId: coop.coopId, coopName: coop.coopName, how: 'hatched' },
    incubating,
    ...(incubating ? { hatchAt: now + TUNING.hatchMs } : {}),
    arrivedAt: now,
  };

  const parent = { at: now, k: DK.parent, a: speciesId };
  let next = withEntry(withEntry(coop, withDiary(a, parent)), withDiary(b, parent));
  next = { ...next, eggs: [...next.eggs, egg] };
  const firstFind = recipeId !== undefined && coop.recipes?.[recipeId] === undefined;
  if (firstFind && recipeId !== undefined) next = { ...next, recipes: { ...coop.recipes, [recipeId]: now } };
  next = { ...next, registry: registerPet(registerPet(next.registry, a.pet), b.pet) };

  return {
    ok: true,
    coop: next,
    eggId,
    speciesId,
    ...(recipeId !== undefined ? { recipeId } : {}),
    firstFind,
    placed: incubating ? 'incubator' : 'basket',
  };
}

/** IDs of the secret recipes this coop has found, ascending. IDs not in `RECIPES` are ignored. */
export function foundRecipeIds(coop: CoopState): number[] {
  return Object.keys(coop.recipes ?? {}).map(Number).filter((id) => RECIPE_IDS.has(id)).sort((x, y) => x - y);
}
