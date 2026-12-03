import type { RecipeRow, TrinketRow } from '../core/journal';
import { getSpecies } from '../data';

// Copy for the Journal.

const UNKNOWN = '???';

const speciesName = (id: number): string => getSpecies(id)?.name ?? UNKNOWN;

export function speciesCountText(found: number, total: number): string {
  return `Species found: ${found} of ${total}`;
}

export function trinketCountText(found: number, total: number): string {
  return `Trinkets found: ${found} of ${total}`;
}

export function kindText(kind: 'real' | 'fantasy' | 'hybrid'): string {
  return kind === 'real' ? 'Real' : kind === 'fantasy' ? 'Fantasy' : 'Hybrid';
}

/** "<A> + <B> = <Hybrid>": the parents only once the recipe is found, the hybrid only once it is discovered. */
export function recipeRowText(row: RecipeRow): string {
  const { recipe, foundAt, hybridKnown } = row;
  const found = foundAt !== undefined;
  const a = found ? speciesName(recipe.a) : UNKNOWN;
  const b = found ? speciesName(recipe.b) : UNKNOWN;
  const hybrid = hybridKnown ? speciesName(recipe.hybrid) : UNKNOWN;
  return `${a} + ${b} = ${hybrid}`;
}

/** A trinket's name, with " (<count>)" when there is more than one, or "???" before it is found. */
export function trinketText(row: TrinketRow): string {
  if (row.count < 1) return UNKNOWN;
  return row.count > 1 ? `${row.trinket.name} (${row.count})` : row.trinket.name;
}

export function foundOnText(at: number): string {
  return `Found ${new Date(at).toLocaleDateString()}`;
}

// Family trees.

export function familyHeading(name: string): string {
  return `${name}'s family`;
}

export const WILD_TEXT = 'Hatched from a wild egg.';
export const UNKNOWN_TEXT = 'Unknown';
export const NOT_IN_JOURNAL = "This pet isn't in your Journal.";
export const YOUR_PETS = 'Your pets';
export const NO_PETS = 'No pets yet.';
export const ALL_TREES = 'All family trees';
export const PARENTS = 'Parents';
export const GRANDPARENTS = 'Grandparents';
export const UNKNOWN_SPECIES = 'Unknown species';
export const YOURS = 'Yours';

/** The name of one parent's group in the Grandparents row. */
export function parentsOfText(name: string): string {
  return `${name}'s parents`;
}
