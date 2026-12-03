import { getSpecies, PLACES, RECIPES, TRINKETS } from '../data';
import type { PlaceDef, RecipeDef, TrinketDef } from '../data';
import { shortIdOf } from './generate';
import type { CoopState, PetEntry, PetId, RegistryEntry } from './types';

/**
 * Read-only Journal views over data the save already holds:
 * species met, secret recipes, trinkets and family trees.
 */

/** Species IDs met in the registry, among your pets or as rivals; ascending, and only IDs this app knows. */
export function discoveredSpeciesIds(coop: CoopState): number[] {
  const ids = new Set<number>();
  for (const e of Object.values(coop.registry)) ids.add(e.speciesId);
  for (const e of Object.values(coop.pets)) ids.add(e.pet.genes.speciesId);
  for (const r of coop.rivals ?? []) ids.add(r.speciesId);
  return [...ids].filter((id) => getSpecies(id) !== undefined).sort((a, b) => a - b);
}

/** How many registry entries have this species. */
export function metCount(coop: CoopState, speciesId: number): number {
  return Object.values(coop.registry).filter((e) => e.speciesId === speciesId).length;
}

export interface RecipeRow { recipe: RecipeDef; foundAt?: number; hybridKnown: boolean }

/** One row per recipe in RECIPES order. `hybridKnown` is true once the hybrid species has been discovered, found recipe or not. */
export function recipeRows(coop: CoopState): RecipeRow[] {
  const discovered = new Set(discoveredSpeciesIds(coop));
  return RECIPES.map((recipe) => {
    const foundAt = coop.recipes?.[recipe.id];
    const hybridKnown = discovered.has(recipe.hybrid);
    return foundAt === undefined ? { recipe, hybridKnown } : { recipe, foundAt, hybridKnown };
  });
}

export interface TrinketRow { trinket: TrinketDef; count: number }
export interface TrinketGroup { place: PlaceDef; rows: TrinketRow[] }

const trinketCount = (coop: CoopState, id: number): number => coop.trinkets?.[id] ?? 0;

/** One group per place in PLACES order; rows follow `place.trinkets`. Unknown trinket IDs are ignored. */
export function trinketGroups(coop: CoopState): TrinketGroup[] {
  return PLACES.map((place) => ({
    place,
    rows: place.trinkets.flatMap((id) => {
      const trinket = TRINKETS.find((t) => t.id === id);
      return trinket ? [{ trinket, count: trinketCount(coop, id) }] : [];
    }),
  }));
}

/** How many known trinkets have been found at least once. */
export function trinketsFound(coop: CoopState): number {
  return TRINKETS.filter((t) => trinketCount(coop, t.id) > 0).length;
}

export function ownPetByShortId(coop: CoopState, shortId: string): PetEntry | undefined {
  return Object.values(coop.pets).find((e) => shortIdOf(e.pet.id) === shortId);
}

export type FamilyNode =
  | { kind: 'known'; shortId: string; name: string; speciesId: number; petId?: PetId; wild: boolean;
      /** null beyond the last generation. */
      parents: FamilyNode[] | null }
  | { kind: 'unknown' };

const registryEntry = (coop: CoopState, shortId: string): RegistryEntry | undefined =>
  Object.hasOwn(coop.registry, shortId) ? coop.registry[shortId] : undefined;

function familyNode(coop: CoopState, shortId: string, depth: number, generations: number): FamilyNode | null {
  const own = ownPetByShortId(coop, shortId);
  const reg = registryEntry(coop, shortId);
  if (!own && !reg) return null;
  const wild = own !== undefined && own.pet.lineage.length === 0;
  const name = own ? own.pet.name : reg!.name;
  const speciesId = own ? own.pet.genes.speciesId : reg!.speciesId;
  let parents: FamilyNode[] | null = null;
  if (depth < generations) {
    const parentIds = own ? own.pet.lineage.map((r) => r.shortId) : reg!.parents;
    // Your own pet's lineage is complete: none at all means wild, so it has no parent nodes. A registry entry with no
    // parents only means none were recorded (a v0.1.0 save, or a rival's snapshot), so it gets one '?' placeholder.
    parents = parentIds.length > 0 || own
      ? parentIds.map((id) => familyNode(coop, id, depth + 1, generations) ?? { kind: 'unknown' })
      : [{ kind: 'unknown' }];
  }
  return { kind: 'known', shortId, name, speciesId, ...(own ? { petId: own.pet.id } : {}), wild, parents };
}

/** The family tree rooted at `rootShortId`, `generations` deep (default 2); null when the root is neither your pet nor in the registry. */
export function familyTree(coop: CoopState, rootShortId: string, generations = 2): FamilyNode | null {
  return familyNode(coop, rootShortId, 0, generations);
}
