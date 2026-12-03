import { describe, expect, it } from 'vitest';
import { BASIC_FOOD_ID, FOODS, SPECIES, TRAITS, getSpecies } from '../data';
import { rollChild, rollPet, shortIdOf } from './generate';
import { sanitizeName } from './names';
import type { Egg, Origin, ParentRef } from './types';

const origin: Origin = { coopId: 'c0ffee00', coopName: 'Test Coop', how: 'hatched' };
const fox = getSpecies(1)!;
const base = { id: 'abcdef0123456789', speciesId: 1, now: 1000, origin };

describe('rollPet', () => {
  it('same seed gives the same pet', () => {
    expect(rollPet({ ...base, seed: 777 })).toEqual(rollPet({ ...base, seed: 777 }));
  });

  it('invariants hold over 2,000 seeds', () => {
    const rollable = new Set(TRAITS.filter((t) => t.rollable).map((t) => t.id));
    const basic = new Set(FOODS.filter((f) => f.basic).map((f) => f.id));
    for (const sp of SPECIES) for (let seed = 1; seed <= 2000; seed++) {
      const speciesId = sp.id;
      const pet = rollPet({ ...base, speciesId, seed });
      const g = pet.genes;
      expect(g.traits[0]).not.toBe(g.traits[1]);
      expect(rollable.has(g.traits[0])).toBe(true);
      expect(rollable.has(g.traits[1])).toBe(true);
      expect(g.favFood).not.toBe(g.hatedFood);
      expect(basic.has(g.favFood)).toBe(false);
      expect(basic.has(g.hatedFood)).toBe(false);
      expect(g.favFood).not.toBe(BASIC_FOOD_ID);
      for (const v of Object.values(pet.stats)) {
        expect(v).toBeGreaterThanOrEqual(10);
        expect(v).toBeLessThanOrEqual(40);
      }
      expect(sp.forms.some((f) => f.id === g.formId)).toBe(true);
      expect(sp.patterns.some((p) => p.id === g.patternId)).toBe(true);
      expect(pet.stage).toBe('baby');
      expect(pet.coopAgeMs).toBe(0);
      expect(pet.careScore).toBe(0);
      expect(pet.bornAt).toBe(1000);
      expect(sanitizeName(pet.name, 12)).toBe(pet.name);
    }
  });

  it('starters are still the original six', () => {
    expect(SPECIES.filter((s) => s.starter).map((s) => s.id)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('uses the given name, otherwise suggests one', () => {
    expect(rollPet({ ...base, seed: 5, name: 'Biscuit' }).name).toBe('Biscuit');
    expect(rollPet({ ...base, seed: 5 }).name.length).toBeGreaterThan(0);
  });

  it('rare rate is about 1 in 64', () => {
    let rare = 0;
    for (let seed = 1; seed <= 64000; seed++) {
      const pet = rollPet({ ...base, seed });
      if (fox.forms.find((f) => f.id === pet.genes.formId)!.rare) rare++;
    }
    expect(rare).toBeGreaterThanOrEqual(700);
    expect(rare).toBeLessThanOrEqual(1300);
  });
});

function eggFrom(parentSeed: number, hatchSeed: number): Egg {
  const parent = rollPet({ ...base, seed: parentSeed });
  const ref: ParentRef = { shortId: shortIdOf(parent.id), speciesId: 1, name: parent.name };
  return { id: 'e1', speciesId: 1, parents: [{ genes: parent.genes, ref }], hatchSeed, origin, incubating: false, arrivedAt: 0 };
}

describe('rollChild', () => {
  it('child resembles parent', () => {
    const red = fox.forms.find((f) => f.key === 'red')!.id;
    const socks = fox.patterns.find((p) => p.key === 'socks')!.id;
    const proto = eggFrom(1, 0);
    proto.parents[0]!.genes = { ...proto.parents[0]!.genes, formId: red, patternId: socks };
    let sameForm = 0;
    let samePattern = 0;
    const n = 2000;
    for (let i = 1; i <= n; i++) {
      const child = rollChild({ id: 'c' + i, egg: { ...proto, hatchSeed: i }, now: 5 });
      if (child.genes.formId === red) sameForm++;
      if (child.genes.patternId === socks) samePattern++;
    }
    expect(sameForm / n).toBeGreaterThanOrEqual(0.7);
    expect(sameForm / n).toBeLessThanOrEqual(0.9);
    expect(samePattern / n).toBeGreaterThanOrEqual(0.55);
  });

  it('rare parent does not pass rarity on', () => {
    const rareForm = fox.forms.find((f) => f.rare)!.id;
    const proto = eggFrom(1, 0);
    proto.parents[0]!.genes = { ...proto.parents[0]!.genes, formId: rareForm };
    let rare = 0;
    const n = 5000;
    for (let i = 1; i <= n; i++) {
      const child = rollChild({ id: 'c' + i, egg: { ...proto, hatchSeed: i }, now: 5 });
      if (fox.forms.find((f) => f.id === child.genes.formId)!.rare) rare++;
    }
    expect(rare / n).toBeLessThan(0.03);
  });

  it('child takes lineage and origin from the egg', () => {
    const egg = eggFrom(3, 99);
    const eggOrigin: Origin = { coopId: 'beefbeef', coopName: 'Far Coop', how: 'egg' };
    egg.origin = eggOrigin;
    const child = rollChild({ id: 'kid00000kid', egg, now: 42 });
    expect(child.lineage).toEqual(egg.parents.map((p) => p.ref));
    expect(child.origin).toEqual(eggOrigin);
    expect(child.seed).toBe(99);
    expect(child.bornAt).toBe(42);
    expect(child.genes.speciesId).toBe(1);
  });

  it('parentless egg rolls like a fresh pet of the egg species', () => {
    const egg: Egg = { id: 'e2', speciesId: 2, parents: [], hatchSeed: 31, origin, incubating: false, arrivedAt: 0 };
    const child = rollChild({ id: 'x', egg, now: 7 });
    expect(child).toEqual(rollPet({ id: 'x', speciesId: 2, seed: 31, now: 7, origin }));
    expect(child.lineage).toEqual([]);
  });
});

describe('shortIdOf', () => {
  it('takes the first 8 chars', () => {
    expect(shortIdOf('abcdef0123456789')).toBe('abcdef01');
  });
});
