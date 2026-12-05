import { FOODS, TUNING } from '../data';
import { wellRested } from './bond';
import { notePamper } from './drift';
import { advance } from './needs';
import type { Needs, PetEntry } from './types';

export type Reaction =
  | 'yum' | 'love' | 'yuck' | 'full' | 'happy' | 'sleepy' | 'awake' | 'too-tired' | 'perky' | 'not-tired';
export interface CareResult { entry: PetEntry; reaction: Reaction; changed: boolean }

const clamp = (n: number): number => Math.min(100, Math.max(0, n));

/** No state change: the decayed entry is returned as-is. */
const unchanged = (entry: PetEntry, reaction: Reaction): CareResult => ({ entry, reaction, changed: false });

/**
 * Apply new needs as care for `served`. Stamps lastCareAt and scores care if that need was below 50. Feeding or
 * playing with an adult whose need was already high counts as a pamper for trait drift.
 */
export function applyCare(
  entry: PetEntry, now: number, needs: Needs, served: keyof Needs, reaction: Reaction,
  life: Partial<PetEntry['life']> = {},
): CareResult {
  const before = entry.life.needs;
  const next: Needs = { hunger: clamp(needs.hunger), fun: clamp(needs.fun), energy: clamp(needs.energy) };
  const needsChanged = next.hunger !== before.hunger || next.fun !== before.fun || next.energy !== before.energy;
  const lifeChanged = Object.keys(life).some((k) => k !== 'lastPatAt');
  if (!needsChanged && !lifeChanged) return unchanged(entry, reaction);
  const score = before[served] < 50 ? 1 : 0;
  const cared = { ...entry.life, ...life, needs: next, lastCareAt: now };
  return {
    entry: {
      pet: { ...entry.pet, careScore: entry.pet.careScore + score },
      life: served === 'hunger' || served === 'fun' ? notePamper(cared, before[served], now) : cared,
    },
    reaction,
    changed: true,
  };
}

export function feed(entry: PetEntry, foodId: number, now: number): CareResult {
  const e = advance(entry, now);
  const { needs, sleeping } = e.life;
  if (sleeping) return unchanged(e, 'sleepy');
  if (foodId === e.pet.genes.hatedFood) return unchanged(e, 'yuck');
  if (needs.hunger >= TUNING.fullAt) return unchanged(e, 'full');
  const food = FOODS.find((f) => f.id === foodId);
  if (!food) return unchanged(e, 'yuck');
  if (foodId === e.pet.genes.favFood) {
    return applyCare(
      e, now, { ...needs, hunger: needs.hunger + food.hunger, fun: needs.fun + food.fun + TUNING.favFoodFunBonus },
      'hunger', 'love',
    );
  }
  return applyCare(e, now, { ...needs, hunger: needs.hunger + food.hunger, fun: needs.fun + food.fun }, 'hunger', 'yum');
}

/**
 * A pat off cooldown `counted` (it trains Charm) and stamps lastPatAt, even when Fun is already full. It is care
 * (`changed`, lastCareAt) only when it actually moved Fun.
 */
export function pat(entry: PetEntry, now: number): CareResult & { counted: boolean } {
  const e = advance(entry, now);
  const last = e.life.lastPatAt;
  if (last !== undefined && now - last < TUNING.patCooldownMs) return { ...unchanged(e, 'happy'), counted: false };
  const r = applyCare(e, now, { ...e.life.needs, fun: e.life.needs.fun + TUNING.patFun }, 'fun', 'happy');
  return { ...r, entry: { ...r.entry, life: { ...r.entry.life, lastPatAt: now } }, counted: true };
}

export function playBall(entry: PetEntry, now: number): CareResult {
  const e = advance(entry, now);
  const n = e.life.needs;
  if (n.energy < TUNING.ballMinEnergy) return unchanged(e, 'too-tired');
  return applyCare(
    e, now,
    { hunger: n.hunger - TUNING.ballHunger, fun: n.fun + TUNING.ballFun, energy: n.energy - TUNING.ballEnergy },
    'fun', 'happy',
  );
}

/**
 * A finished mini-game: needs move by `delta` (energy and hunger deltas are negative), clamped, as care for Fun.
 * A finished game always counts as care, even when every need was already at its clamp. `funBefore` is the Fun of
 * the entry advanced to `now`, the baseline for the Fun actually gained.
 */
export function playGame(entry: PetEntry, now: number, delta: Needs): CareResult & { funBefore: number } {
  const e = advance(entry, now);
  const n = e.life.needs;
  const r = applyCare(
    e, now, { hunger: n.hunger + delta.hunger, fun: n.fun + delta.fun, energy: n.energy + delta.energy }, 'fun', 'happy',
  );
  const cared = r.changed ? r.entry : { ...e, life: { ...e.life, lastCareAt: now } };
  return { entry: cared, reaction: 'happy', changed: true, funBefore: n.fun };
}

export function toggleRest(entry: PetEntry, now: number): CareResult {
  const e = advance(entry, now);
  if (e.life.sleeping) {
    // Waking is not care: no lastCareAt or careScore change.
    return { entry: { ...e, life: wellRested({ ...e.life, sleeping: false }) }, reaction: 'awake', changed: true };
  }
  return applyCare(e, now, e.life.needs, 'energy', 'sleepy', { sleeping: true });
}
