import { SPECIES } from './species';

/** Working names for the 8 league tiers, in order. Append-only like the table they label. */
export const LEAGUE_TIER_NAMES: readonly string[] = ['Sprout', 'Pebble', 'Clover', 'Acorn', 'Brook', 'Thistle', 'Summit', 'Champion'];

/** Species a league opponent or Sparring partner may be: everything that is not a hybrid. */
export const BASE_SPECIES = SPECIES.filter((s) => s.kind !== 'hybrid');
