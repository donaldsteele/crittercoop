import type { SoftSpecies } from '../softPet';
import { FOX } from './fox';

// Art, not frozen: every species drawn in the soft style (soft art, phase 2), by species key. A species missing here
// is still drawn from its pixel sheet.
export const SOFT_SPECIES: Partial<Record<string, SoftSpecies>> = {
  fox: FOX,
};
