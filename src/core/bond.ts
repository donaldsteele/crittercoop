import { TUNING } from '../data';
import { dayIndex } from './day';
import { perkOf } from './trinketPerks';
import type { BondStep, PetEntry, PetLife } from './types';

/** A pet's Bond with its keeper, 0 to 100; 0 when it has none yet. */
export function bondValue(entry: PetEntry): number {
  return entry.life.bond?.value ?? 0;
}

/** The named step a Bond value sits on: Friendly, then Close from 25, Trusted from 50, Best from 80. */
export function bondStep(value: number): BondStep {
  return value >= 80 ? 'best' : value >= 50 ? 'trusted' : value >= 25 ? 'close' : 'friendly';
}

/**
 * Adds Bond, keeping to bondPerDay a UTC day and a cap of 100. Pure: returns a new entry.
 * `added` is what actually went in; `stepUp` is the new step, set only when it is higher than the one before.
 */
export function addBond(entry: PetEntry, amount: number, now: number): { entry: PetEntry; added: number; stepUp?: BondStep } {
  const day = dayIndex(now);
  const prev = entry.life.bond;
  const value = prev?.value ?? 0;
  const gained = prev && prev.day === day ? prev.gained : 0;
  const added = Math.max(0, Math.min(amount, TUNING.bondPerDay + (perkOf(entry.life).bondPerDay ?? 0) - gained, 100 - value));
  // A new day starts a fresh set of visits; tucked carries on, since a pet can sleep through midnight.
  const { visits: _old, ...kept } = prev ?? {};
  const base = prev && prev.day !== day ? kept : prev; // kept still holds giftDay
  // A giftDay in the future (collected while the clock ran ahead) is re-dated to today, as a training record is.
  const gd = prev?.giftDay;
  const redated = gd !== undefined && gd > day ? { giftDay: day } : {};
  const next = { ...base, ...redated, value: value + added, day, gained: gained + added };
  const out = { entry: { ...entry, life: { ...entry.life, bond: next } }, added };
  const before = bondStep(value);
  const after = bondStep(next.value);
  return after !== before && next.value > value ? { ...out, stepUp: after } : out;
}

/** Extra to a training or expedition roll for a Bond value: 1 for every 20, up to bondExpBonusMax. */
export function bondRollBonus(value: number): number {
  return Math.min(TUNING.bondExpBonusMax, Math.floor(value / 20));
}

/** How much longer than runawayAfterMs a pet with this Bond waits before running away. */
export function runawayGraceMs(value: number): number {
  return Math.round((TUNING.bondRunawayGraceMaxMs * value) / 100);
}

/** Waking a tucked pet: it is well rested, so Fun rises by wellRestedFun (clamped at 100) and tucked is cleared. */
export function wellRested(life: PetLife): PetLife {
  if (!life.bond?.tucked) return life;
  const { tucked: _t, ...bond } = life.bond;
  return { ...life, bond, needs: { ...life.needs, fun: Math.min(100, life.needs.fun + TUNING.wellRestedFun) } };
}

export type TrickKey = 'spin' | 'hop' | 'dance';

/** The tricks a pet knows at a Bond value: spin from Close, hop from Trusted, dance from Best. */
export function tricksKnown(value: number): TrickKey[] {
  return value >= 80 ? ['spin', 'hop', 'dance'] : value >= 50 ? ['spin', 'hop'] : value >= 25 ? ['spin'] : [];
}

/** Extra training points a day for a Bond value: bondTrainBonus from Trusted. */
export function bondTrainBonus(value: number): number {
  return value >= 50 ? TUNING.bondTrainBonus : 0;
}

/** What each named step unlocks, for the UI. */
export const BOND_UNLOCKS: readonly { step: BondStep; text: string }[] = [
  { step: 'close', text: 'Learns a trick' },
  { step: 'trusted', text: 'Trains 2 more points a day' },
  { step: 'best', text: 'Brings you a gift each day' },
];
