import { getSpecies } from './species';

/** A secret recipe: combining species `a` and `b` (a < b, both base species) lays a `hybrid` egg. */
export interface RecipeDef { id: number; key: string; a: number; b: number; hybrid: number }

export const RECIPES: readonly RecipeDef[] = [
  { id: 1, key: 'fox-phoenix', a: 1, b: 10, hybrid: 13 },
  { id: 2, key: 'axolotl-dragon', a: 3, b: 4, hybrid: 14 },
  { id: 3, key: 'mossling-hedgehog', a: 6, b: 8, hybrid: 15 },
  { id: 4, key: 'owl-jackalope', a: 2, b: 11, hybrid: 16 },
  { id: 5, key: 'slime-penguin', a: 5, b: 9, hybrid: 17 },
  { id: 6, key: 'red-panda-griffin', a: 7, b: 12, hybrid: 18 },
  { id: 7, key: 'slime-phoenix', a: 5, b: 10, hybrid: 19 },
  { id: 8, key: 'axolotl-mossling', a: 3, b: 6, hybrid: 20 },
];

/** The recipe for a pair of species, in either order; undefined if there is none (same species, or a hybrid). */
export function findRecipe(a: number, b: number): RecipeDef | undefined {
  const [lo, hi] = a < b ? [a, b] : [b, a];
  return RECIPES.find((r) => r.a === lo && r.b === hi);
}

/** True for a hybrid species (only made by combining); false for base species and unknown ids. */
export function isHybrid(speciesId: number): boolean {
  return getSpecies(speciesId)?.kind === 'hybrid';
}
