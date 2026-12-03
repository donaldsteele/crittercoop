import { TUNING } from '../data';
import type { StatKey } from '../data/stories';
import { trainStat } from './training';
import type { Pet, PetEntry } from './types';

const STATS: readonly StatKey[] = ['brawn', 'speed', 'wits', 'charm'];

export function isGrownUp(pet: Pet): boolean {
  return pet.stage === 'adult';
}

/** Coop time left before a baby grows up: null for an adult, 0 once it is due. */
export function growsUpInMs(pet: Pet): number | null {
  if (isGrownUp(pet)) return null;
  return Math.max(0, TUNING.babyToAdultMs - pet.coopAgeMs);
}

/**
 * Grow a baby with babyToAdultMs of Coop time into an adult, adding growStatBonus to every stat up to the training
 * cap. Anything else, including a pet that ran away (it grows once it is home), comes back unchanged.
 */
export function growUp(entry: PetEntry): { entry: PetEntry; grew: boolean } {
  if (entry.life.ranAwayAt !== undefined || growsUpInMs(entry.pet) !== 0) return { entry, grew: false };
  let pet: Pet = { ...entry.pet, stage: 'adult' };
  for (const stat of STATS) pet = trainStat(pet, stat, TUNING.growStatBonus).pet;
  return { entry: { ...entry, pet }, grew: true };
}
