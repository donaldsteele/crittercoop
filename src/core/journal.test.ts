import { describe, expect, it } from 'vitest';
import m5Json from '../../tests/fixtures/save.m5.json';
import v1Json from '../../tests/fixtures/save.v1.json';
import { migrate } from '../store/save';
import { PLACES, RECIPES } from '../data';
import { newCoop } from './coop';
import { testEnv } from './env';
import { rollPet, shortIdOf } from './generate';
import {
  discoveredSpeciesIds,
  familyTree,
  metCount,
  ownPetByShortId,
  recipeRows,
  trinketGroups,
  trinketsFound,
  type FamilyNode,
} from './journal';
import type { CoopState, OpResult, ParentRef, PetId, PetLife, RegistryEntry, Rival } from './types';

const T0 = Date.UTC(2026, 11, 3, 10, 0, 0);
const FOX = 1;
const OWL = 2;
const PENGUIN = 9;
const EMBERFOX = 13;

const saveM5 = JSON.parse(JSON.stringify(m5Json)) as { coop: CoopState };

function ok<T>(r: OpResult<T>): Extract<OpResult<T>, { ok: true }> {
  if (!r.ok) throw new Error(`expected ok, got ${r.error}`);
  return r as Extract<OpResult<T>, { ok: true }>;
}

/** An empty-egged coop from a fixed testEnv. */
function emptyCoop(): CoopState {
  return { ...ok(newCoop('Moon barn', testEnv(T0, 1))).coop, eggs: [] };
}

/** Add a pet rolled from a fixed seed. */
function addPet(coop: CoopState, id: PetId, speciesId: number, seed: number, name: string, lineage: ParentRef[] = []): CoopState {
  const pet = rollPet({ id, speciesId, seed, now: T0, name, lineage, origin: { coopId: coop.coopId, coopName: coop.coopName, how: 'hatched' } });
  const life: PetLife = { needs: { hunger: 100, fun: 100, energy: 100 }, place: 'coop', updatedAt: T0, lastCareAt: T0, sleeping: false };
  return { ...coop, pets: { ...coop.pets, [id]: { pet, life } } };
}

function withRegistry(coop: CoopState, entries: RegistryEntry[]): CoopState {
  const registry = { ...coop.registry };
  for (const e of entries) registry[e.shortId] = e;
  return { ...coop, registry };
}

const entry = (shortId: string, name: string, speciesId: number, parents: string[] = []): RegistryEntry => ({ shortId, name, speciesId, parents });
const ref = (e: RegistryEntry): ParentRef => ({ shortId: e.shortId, speciesId: e.speciesId, name: e.name });

type Known = Extract<FamilyNode, { kind: 'known' }>;
function known(n: FamilyNode | null | undefined): Known {
  if (!n || n.kind !== 'known') throw new Error(`expected a known node, got ${JSON.stringify(n)}`);
  return n;
}

const PET = 'a1a1a1a1b2b2';
const A = entry('aaaa0001', 'Alder', FOX, ['cccc0003', 'dddd0004']);
const B = entry('bbbb0002', 'Birch', OWL);
const C = entry('cccc0003', 'Cedar', FOX);

describe('discovered species', () => {
  it('discoveredSpeciesIds unions registry, pets and rivals', () => {
    let coop = withRegistry(emptyCoop(), [entry('f0f0f0f0', 'Rusty', FOX)]);
    coop = addPet(coop, PET, OWL, 7, 'Hoot');
    const rival: Rival = { code: 'x', petId: 'eeeeeeeeeeee', name: 'Waddle', speciesId: PENGUIN, coopName: 'Ice barn', lastAt: T0, w: 1, l: 0 };
    coop = { ...coop, rivals: [rival] };
    expect(discoveredSpeciesIds(coop)).toEqual([FOX, OWL, PENGUIN]);
  });

  it("a species from a newer app keeps its name, is drawn as the '?' egg, and isn't discovered", () => {
    const X = entry('9999aaaa', 'Zorp', 200);
    let coop = withRegistry(emptyCoop(), [X]);
    coop = addPet(coop, PET, FOX, 11, 'Kit', [ref(X)]);
    expect(discoveredSpeciesIds(coop)).toEqual([FOX]);
    const parent = known(known(familyTree(coop, shortIdOf(PET))).parents?.[0]);
    expect(parent).toMatchObject({ kind: 'known', shortId: X.shortId, name: 'Zorp', speciesId: 200, wild: false });
  });

  it('a v0.1.0 save fills the Journal from its registry', () => {
    const coop = migrate(JSON.parse(JSON.stringify(v1Json))).coop;
    expect(discoveredSpeciesIds(coop)).toEqual([OWL, 3]);
    for (const { pet } of Object.values(coop.pets)) {
      expect(known(familyTree(coop, shortIdOf(pet.id)))).toMatchObject({ kind: 'known', name: pet.name, petId: pet.id });
    }
  });

  it('the M5 save discovers 8 species, Wyrmlotl among them', () => {
    expect(discoveredSpeciesIds(saveM5.coop)).toEqual([1, 2, 3, 4, 5, 6, 10, 14]);
  });

  it('metCount counts registry entries', () => {
    expect(metCount(saveM5.coop, OWL)).toBe(2);
    expect(metCount(saveM5.coop, PENGUIN)).toBe(0);
  });
});

describe('recipes', () => {
  it('recipeRows', () => {
    const rows = recipeRows(saveM5.coop);
    expect(rows.map((r) => r.recipe.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(rows[1]).toEqual({ recipe: RECIPES[1], foundAt: saveM5.coop.recipes![2], hybridKnown: true });
    expect(rows[1]!.foundAt).toBe(1773508140000);
    expect(rows[0]!.hybridKnown).toBe(false);
    expect('foundAt' in rows[0]!).toBe(false);
  });

  it('a hybrid met without its recipe', () => {
    const coop = { ...withRegistry(emptyCoop(), [entry('e1e1e1e1', 'Blaze', EMBERFOX)]), recipes: {} };
    const row = recipeRows(coop)[0]!;
    expect(row.recipe.id).toBe(1);
    expect(row.hybridKnown).toBe(true);
    expect(row.foundAt).toBeUndefined();
  });
});

describe('trinkets', () => {
  it('trinketGroups and trinketsFound', () => {
    const coop = { ...emptyCoop(), trinkets: { 1: 3, 6: 1, 99: 2 } };
    const groups = trinketGroups(coop);
    expect(groups.map((g) => g.place.id)).toEqual(PLACES.map((p) => p.id));
    expect(groups).toHaveLength(4);
    expect(groups[0]!.place.name).toBe('Mossy Woods');
    expect(groups[0]!.rows.map((r) => r.trinket.id)).toEqual([1, 2, 3, 4]);
    expect(groups[0]!.rows[0]!.count).toBe(3);
    expect(groups[0]!.rows[1]!.count).toBe(0);
    expect(groups[1]!.place.name).toBe('Crystal Caves');
    expect(groups[1]!.rows.find((r) => r.trinket.id === 6)!.count).toBe(1);
    expect(groups.flatMap((g) => g.rows).some((r) => r.trinket.id === 99)).toBe(false);
    expect(trinketsFound(coop)).toBe(2);
  });

  it('a coop with no trinkets field finds none', () => {
    const coop = emptyCoop();
    delete coop.trinkets;
    expect(trinketsFound(coop)).toBe(0);
    expect(trinketGroups(coop).every((g) => g.rows.every((r) => r.count === 0))).toBe(true);
  });
});

describe('family trees', () => {
  it('ownPetByShortId finds your pet by its short ID', () => {
    const coop = addPet(emptyCoop(), PET, FOX, 3, 'Kit');
    expect(ownPetByShortId(coop, shortIdOf(PET))?.pet.id).toBe(PET);
    expect(ownPetByShortId(coop, 'deadbeef')).toBeUndefined();
  });

  it('an own pet with no lineage is wild', () => {
    const coop = addPet(emptyCoop(), PET, FOX, 3, 'Kit');
    expect(familyTree(coop, shortIdOf(PET))).toEqual({
      kind: 'known', shortId: shortIdOf(PET), name: 'Kit', speciesId: FOX, petId: PET, wild: true, parents: [],
    });
  });

  it("an own pet's parents come from its lineage, grandparents from the registry", () => {
    let coop = withRegistry(emptyCoop(), [A, B, C]);
    coop = addPet(coop, PET, OWL, 5, 'Sprout', [ref(A), ref(B)]);
    const root = known(familyTree(coop, shortIdOf(PET)));
    expect(root).toMatchObject({ name: 'Sprout', speciesId: OWL, petId: PET, wild: false });
    expect(root.parents).toHaveLength(2);
    const a = known(root.parents![0]);
    const b = known(root.parents![1]);
    expect(a).toMatchObject({ shortId: A.shortId, name: 'Alder', speciesId: FOX, wild: false });
    expect(a.petId).toBeUndefined();
    expect(b).toMatchObject({ shortId: B.shortId, name: 'Birch', speciesId: OWL });
    expect(a.parents).toHaveLength(2);
    const c = known(a.parents![0]);
    expect(c).toMatchObject({ shortId: C.shortId, name: 'Cedar' });
    expect(c.parents).toBeNull();
    expect(a.parents![1]).toEqual({ kind: 'unknown' });
    expect(b.parents).toEqual([{ kind: 'unknown' }]);
  });

  it('a parent that is your own pet shows its current name', () => {
    let coop = withRegistry(emptyCoop(), [entry(shortIdOf('fafafafa0000'), 'Old name', FOX)]);
    coop = addPet(coop, 'fafafafa0000', FOX, 9, 'New name');
    coop = addPet(coop, PET, FOX, 5, 'Kit', [{ shortId: 'fafafafa', speciesId: FOX, name: 'Old name' }]);
    const parent = known(known(familyTree(coop, shortIdOf(PET))).parents![0]);
    expect(parent).toMatchObject({ name: 'New name', petId: 'fafafafa0000', wild: true, parents: [] });
  });

  it('a missing parent entry is unknown', () => {
    const coop = addPet(emptyCoop(), PET, FOX, 5, 'Kit', [{ shortId: '12345678', speciesId: FOX, name: 'Ghost' }]);
    expect(known(familyTree(coop, shortIdOf(PET))).parents).toEqual([{ kind: 'unknown' }]);
  });

  it('a registry cycle stops at two generations', () => {
    const coop = withRegistry(emptyCoop(), [entry('aaaa0001', 'Alder', FOX, ['bbbb0002']), entry('bbbb0002', 'Birch', OWL, ['aaaa0001'])]);
    const root = known(familyTree(coop, 'aaaa0001'));
    const b = known(root.parents![0]);
    expect(b.shortId).toBe('bbbb0002');
    const a2 = known(b.parents![0]);
    expect(a2.shortId).toBe('aaaa0001');
    expect(a2.parents).toBeNull();
    expect(known(familyTree(coop, 'aaaa0001', 5)).parents).toHaveLength(1);
  });

  it('re-rooting on an ancestor shows its own parents', () => {
    let coop = withRegistry(emptyCoop(), [A, B, C]);
    coop = addPet(coop, PET, OWL, 5, 'Sprout', [ref(A), ref(B)]);
    const root = known(familyTree(coop, A.shortId));
    expect(root).toMatchObject({ shortId: A.shortId, name: 'Alder', speciesId: FOX, wild: false });
    expect(root.petId).toBeUndefined();
    const c = known(root.parents![0]);
    expect(c.shortId).toBe(C.shortId);
    expect(c.parents).toEqual([{ kind: 'unknown' }]);
    expect(root.parents![1]).toEqual({ kind: 'unknown' });
  });

  it('an unknown root is null', () => {
    expect(familyTree(emptyCoop(), 'deadbeef')).toBeNull();
    expect(familyTree(emptyCoop(), '__proto__')).toBeNull();
  });

  it('the M5 Wyrmlotl tree names its parents', () => {
    const root = known(familyTree(saveM5.coop, '504e24fe'));
    expect(root.speciesId).toBe(14);
    expect(root.parents!.map((p) => known(p).shortId)).toEqual(['5d4a5d4a', '5b0b5b0b']);
  });
});
