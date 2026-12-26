import type { SoftSpecies } from '../softPet';
import { AXOLOTL } from './axolotl';
import { FOX } from './fox';
import { HEDGEHOG } from './hedgehog';
import { OWL } from './owl';
import { PENGUIN } from './penguin';
import { RED_PANDA } from './red-panda';

// Art, not frozen: every species drawn in the soft style (soft art, phase 2), by species key. A species missing here
// is still drawn from its pixel sheet.
export const SOFT_SPECIES: Partial<Record<string, SoftSpecies>> = {
  fox: FOX,
  axolotl: AXOLOTL,
  owl: OWL,
  'red-panda': RED_PANDA,
  hedgehog: HEDGEHOG,
  penguin: PENGUIN,
};
