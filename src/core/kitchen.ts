import { GATHER_DROPS, KITCHEN_TUNING, TUNING, getDish } from '../data';
import type { GatherKey, KitchenGameKey } from '../data';
import { addBond, wellRested } from './bond';
import { applyCare } from './care';
import type { Reaction } from './care';
import { carable, dayIndex, withEntry } from './coop';
import type { Env } from './env';
import type { Tier } from './games/common';
import { noteBest } from './medals';
import type { BestReport } from './medals';
import { noteEvents } from './tally';
import { hash32 } from './hash';
import { advance } from './needs';
import { createRng } from './rng';
import type { BondStep, CoopState, OpResult, PetEntry, PetId } from './types';

/** A finished Kitchen game: gathering games (Berry Patch, Pond, Forage) or Stir for cooking. */
export interface KitchenResult { sessionId: string; game: KitchenGameKey; score: number }

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });
const validScore = (score: number): boolean => Number.isFinite(score) && score >= 0;

/** Reward tier for a score: 0 below the first threshold, 2 at or above the second. */
export function kitchenTier(game: KitchenGameKey, score: number): Tier {
  const [t1, t2] = KITCHEN_TUNING[game].tiers;
  return score >= t2 ? 2 : score >= t1 ? 1 : 0;
}

/** The `kitchenBest` field to spread into a coop: nothing while the best is still 0. */
const withKitchenBest = (coop: CoopState, game: KitchenGameKey, best: number): Pick<CoopState, 'kitchenBest'> =>
  best > 0 ? { kitchenBest: { ...coop.kitchenBest, [game]: best } } : {};

/** What a gathering round brings home: 2 items at tier 0, 3 or 4 at tier 1, 5 at tier 2, each drawn by weight. */
export function gatherYield(game: GatherKey, tier: Tier, seed: number): Record<number, number> {
  const rng = createRng(hash32('gather', seed));
  const count = tier === 0 ? 2 : tier === 1 ? 3 + rng.int(2) : 5;
  const found: Record<number, number> = {};
  for (let i = 0; i < count; i++) {
    const id = rng.weighted(GATHER_DROPS[game]);
    found[id] = (found[id] ?? 0) + 1;
  }
  return found;
}

export function finishGather(
  coop: CoopState, result: KitchenResult, seed: number, now: number,
): OpResult<{ found: Record<number, number>; best: BestReport }> {
  if (result.game === 'stir' || !validScore(result.score)) return fail('bad-result');
  const found = gatherYield(result.game, kitchenTier(result.game, result.score), seed);
  const inventory = { ...coop.inventory };
  for (const [id, n] of Object.entries(found)) inventory[Number(id)] = (inventory[Number(id)] ?? 0) + n;
  const noted = noteBest(coop.kitchenBest?.[result.game] ?? 0, result.score, (s) => kitchenTier(result.game as GatherKey, s));
  const next: CoopState = { ...coop, inventory, ...withKitchenBest(coop, result.game, noted.best) };
  return { ok: true, coop: noteEvents(next, ['gather'], now), found, best: noted.report };
}

/** Food id → how many more of it the dish needs. Empty means it can be cooked. */
export function missingFor(coop: CoopState, dishId: number): Record<number, number> {
  const out: Record<number, number> = {};
  for (const [id, need] of Object.entries(getDish(dishId)?.ingredients ?? {})) {
    const short = need - (coop.inventory[Number(id)] ?? 0);
    if (short > 0) out[Number(id)] = short;
  }
  return out;
}

export function finishCook(coop: CoopState, dishId: number, result: KitchenResult, now: number): OpResult<{ made: 1 | 2; best: BestReport }> {
  const dish = getDish(dishId);
  if (!dish) return fail('no-dish');
  if (result.game !== 'stir' || !validScore(result.score)) return fail('bad-result');
  if (Object.keys(missingFor(coop, dishId)).length > 0) return fail('missing');
  const inventory = { ...coop.inventory };
  for (const [id, need] of Object.entries(dish.ingredients)) inventory[Number(id)] = (inventory[Number(id)] ?? 0) - need;
  const made = kitchenTier('stir', result.score) === 2 ? 2 : 1;
  const treats = { ...coop.treats, [dishId]: (coop.treats?.[dishId] ?? 0) + made };
  const noted = noteBest(coop.kitchenBest?.stir ?? 0, result.score, (s) => kitchenTier('stir', s));
  const next: CoopState = { ...coop, inventory, treats, ...withKitchenBest(coop, 'stir', noted.best) };
  return { ok: true, coop: noteEvents(next, ['cook'], now), made, best: noted.report };
}

/** Treats this pet has eaten today: 0 on a new day. */
const eatenToday = (entry: PetEntry, now: number): number => {
  const t = entry.life.treats;
  return t && t.day === dayIndex(now) ? t.count : 0;
};

/** The Energy a treat would give this pet now (returns shrink with each treat in a day), or why it refuses. */
export function treatGain(
  entry: PetEntry, dishId: number, now: number,
): { gain: number } | { refusal: 'yuck' | 'not-tired' } {
  const dish = getDish(dishId);
  if (!dish) return { refusal: 'yuck' };
  if (Object.keys(dish.ingredients).some((id) => Number(id) === entry.pet.genes.hatedFood)) return { refusal: 'yuck' };
  const energy = entry.life.needs.energy;
  if (energy >= TUNING.fullAt) return { refusal: 'not-tired' };
  const nominal = TUNING.treatEnergy[eatenToday(entry, now)] ?? TUNING.treatEnergyFloor;
  return { gain: Math.min(100 - energy, nominal + (dish.hearty ? TUNING.treatHeartyBonus : 0)) };
}

/** Feed a cooked treat: wakes a sleeping pet, restores Energy and Fun, and counts as care. */
export function feedTreat(
  coop: CoopState, petId: PetId, dishId: number, env: Env,
): OpResult<{ reaction: Reaction; gain: number; bondStepUp?: BondStep }> {
  const found = carable(coop, petId);
  if (typeof found === 'string') return fail(found);
  const stock = coop.treats?.[dishId] ?? 0;
  if (stock <= 0) return fail('no-treat');
  const now = env.now();
  const e = advance(found, now);
  const r = treatGain(e, dishId, now);
  if ('refusal' in r) return { ok: true, coop: withEntry(coop, e), reaction: r.refusal, gain: 0 };
  const dish = getDish(dishId)!;
  const fav = Object.keys(dish.ingredients).some((id) => Number(id) === e.pet.genes.favFood);
  const woke = { ...e, life: wellRested({ ...e.life, sleeping: false }) };
  const { needs } = woke.life;
  const cared = applyCare(
    woke, now,
    { ...needs, energy: needs.energy + r.gain, fun: needs.fun + TUNING.treatFun + (fav ? TUNING.favFoodFunBonus : 0) },
    'energy', 'perky', { treats: { day: dayIndex(now), count: eatenToday(e, now) + 1 } },
  );
  const bond = addBond(cared.entry, TUNING.bondCare, now);
  return {
    ok: true,
    coop: noteEvents({ ...withEntry(coop, bond.entry), treats: { ...coop.treats, [dishId]: stock - 1 } }, ['treat'], now),
    reaction: 'perky',
    gain: r.gain,
    ...(bond.stepUp ? { bondStepUp: bond.stepUp } : {}),
  };
}
