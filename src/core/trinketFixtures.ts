import type { Genes, Needs, Pet, PetEntry } from './types';

export const T0 = Date.UTC(2026, 11, 5, 10, 0, 0);
export const PET_ID = 'abcdef0123456789';

/** A pet with neutral traits (3 Brave, 4 Shy), so decay runs at the plain TUNING rates. */
/** Test-only helper. */
export function entry(over: { needs?: Partial<Needs>; sleeping?: boolean; wearing?: number } = {}): PetEntry {
  const genes: Genes = {
    speciesId: 1, formId: 0, patternId: 0, size: 'normal', traits: [3, 4], favFood: 9, hatedFood: 8,
    favGame: 0, fear: 0, habit: 0, speech: 1, quirk: 1,
  };
  const pet: Pet = {
    id: PET_ID, name: 'Pip', seed: 1, genes, stats: { brawn: 1, speed: 1, wits: 1, charm: 1 },
    stage: 'baby', bornAt: T0, coopAgeMs: 0, careScore: 0,
    origin: { coopId: 'c0ffee00', coopName: 'Test', how: 'hatched' }, lineage: [],
  };
  return {
    pet,
    life: {
      needs: { hunger: 100, fun: 100, energy: 100, ...over.needs },
      place: 'coop', updatedAt: T0, lastCareAt: T0 - 1, sleeping: over.sleeping ?? false,
      ...(over.wearing !== undefined ? { wearing: over.wearing } : {}),
    },
  };
}
