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
