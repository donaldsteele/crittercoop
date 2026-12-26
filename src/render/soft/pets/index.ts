import type { SoftSpecies } from '../softPet';
import { AXOLOTL } from './axolotl';
import { BOGALOTL } from './bogalotl';
import { DRAGON } from './dragon';
import { EMBERFOX } from './emberfox';
import { FOX } from './fox';
import { GRIFFIN } from './griffin';
import { HEDGEHOG } from './hedgehog';
import { HOOTALOPE } from './hootalope';
import { JACKALOPE } from './jackalope';
import { MOSSLING } from './mossling';
import { OWL } from './owl';
import { PENGUIN } from './penguin';
import { PHOENIX } from './phoenix';
import { PUDDLEGUIN } from './puddleguin';
import { RED_PANDA } from './red-panda';
import { RUSTGRIFF } from './rustgriff';
import { SLIME } from './slime';
import { SUNJELLY } from './sunjelly';
import { THISTLEHOG } from './thistlehog';
import { WYRMLOTL } from './wyrmlotl';

// Art, not frozen: every species drawn in the soft style (soft art, phase 2), by species key. Every species is here; one
// missing would draw nothing (its silhouette and egg fall back to the plain egg's).
export const SOFT_SPECIES: Partial<Record<string, SoftSpecies>> = {
  fox: FOX,
  axolotl: AXOLOTL,
  owl: OWL,
  'red-panda': RED_PANDA,
  hedgehog: HEDGEHOG,
  penguin: PENGUIN,
  slime: SLIME,
  dragon: DRAGON,
  mossling: MOSSLING,
  phoenix: PHOENIX,
  jackalope: JACKALOPE,
  griffin: GRIFFIN,
  emberfox: EMBERFOX,
  wyrmlotl: WYRMLOTL,
  thistlehog: THISTLEHOG,
  hootalope: HOOTALOPE,
  puddleguin: PUDDLEGUIN,
  rustgriff: RUSTGRIFF,
  sunjelly: SUNJELLY,
  bogalotl: BOGALOTL,
};
