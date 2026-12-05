import { getTrinketPerk } from '../data';
import type { TrinketEffect } from '../data';
import type { PetLife } from './types';

/** The worn trinket's effect, or `{}` for none or an id this version does not know. */
export function perkOf(life: PetLife): TrinketEffect {
  return life.wearing === undefined ? {} : (getTrinketPerk(life.wearing)?.effect ?? {});
}
