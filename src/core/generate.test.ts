import { describe, expect, it } from 'vitest';
import { BASIC_FOOD_ID, FOODS, SPECIES, TRAITS, getSpecies } from '../data';
import { combineSpecies, rollBlend, rollChild, rollPet, shortIdOf } from './generate';
import { createRng } from './rng';
import { hash32 } from './hash';
import { sanitizeName } from './names';
import type { Egg, Genes, Origin, ParentRef } from './types';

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
  }, 60_000); // 40,000 pets: slow on a busy CI runner, so it gets more than the 5 s default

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

  // FNV-1a of the whole child Pet JSON, taken from the M4 rollChild before M5 touched it (PF6).
  const ONE_PARENT_SNAPSHOT = [
    0x6f727116, 0x598bcd8a, 0x7ce150dd, 0x6b40b472, 0x9481dc6b, 0x78421e83, 0x7ecc0098, 0x8a0e2b31, 0x3a737e9b, 0xe9419081,
    0x3678b80d, 0x7ae44173, 0xdf3cc549, 0xd7c84ce1, 0xd0a8d8c2, 0x60389540, 0xc7f5d03a, 0x1d35a21e, 0x1358b080, 0x0bd67a3e,
    0x66b54864, 0x8126d4d6, 0x5768a248, 0x6a4ec8d4, 0x9616d6db, 0x012a1766, 0x0b23621b, 0x59decee6, 0x8f20e564, 0x6348cd29,
    0x41d7b0a2, 0x2a2f1d96, 0x01d84648, 0xba84a0da, 0x7e8c6297, 0xcb02322c, 0xe14eace4, 0xf3bf70c1, 0x319cfe27, 0x52b07bfd,
    0x7337cc2f, 0x8b7573b8, 0xf2fa77ce, 0xd18d4efe, 0xd70ae55c, 0x8ded2a5d, 0xcf06e1cc, 0x92ecd252, 0x248b032d, 0x01fad859,
  ];

  function oneParentEgg(i: number): Egg {
    const speciesId = ((i - 1) % 12) + 1;
    const parent = rollPet({ id: 'p' + i, speciesId, seed: 9000 + i, now: 1, origin });
    const ref: ParentRef = { shortId: shortIdOf(parent.id), speciesId, name: parent.name };
    return { id: 'e' + i, speciesId, parents: [{ genes: parent.genes, ref }], hatchSeed: i * 7919, origin, incubating: false, arrivedAt: 0 };
  }

  it('rollChild with one parent is unchanged', () => {
    for (let i = 1; i <= 50; i++) {
      const child = rollChild({ id: 'kid' + i, egg: oneParentEgg(i), now: 500 + i });
      expect([i, hash32(JSON.stringify(child))]).toEqual([i, ONE_PARENT_SNAPSHOT[i - 1]]);
    }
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

const AL = 21; // aloof (drift, not rollable)
const CL = 22; // clingy (drift, not rollable)

function parentGenes(speciesId: number, seed: number, over: Partial<Genes> = {}): Genes {
  return { ...rollPet({ ...base, speciesId, seed }).genes, ...over };
}

function blendEgg(g0: Genes, g1: Genes, speciesId: number, hatchSeed: number): Egg {
  const ref = (g: Genes, n: string): ParentRef => ({ shortId: n.padEnd(8, '0'), speciesId: g.speciesId, name: n });
  return {
    id: 'e9', speciesId, hatchSeed, origin, incubating: false, arrivedAt: 0,
    parents: [{ genes: g0, ref: ref(g0, 'mum') }, { genes: g1, ref: ref(g1, 'dad') }],
  };
}

function isRare(speciesId: number, formId: number): boolean {
  return getSpecies(speciesId)!.forms.find((f) => f.id === formId)!.rare;
}

describe('combineSpecies', () => {
  it('combineSpecies finds the recipe either way round', () => {
    for (let seed = 1; seed <= 200; seed++) {
      expect(combineSpecies(1, 10, createRng(seed))).toEqual({ speciesId: 13, recipeId: 1 });
      expect(combineSpecies(10, 1, createRng(seed))).toEqual({ speciesId: 13, recipeId: 1 });
    }
  });

  it('a non-recipe pair gives either parent\'s species about equally', () => {
    let fox = 0;
    const n = 2000;
    for (let seed = 1; seed <= n; seed++) {
      const r = combineSpecies(1, 2, createRng(seed));
      expect(r.recipeId).toBeUndefined();
      expect([1, 2]).toContain(r.speciesId);
      if (r.speciesId === 1) fox++;
    }
    expect(fox / n).toBeGreaterThanOrEqual(0.45);
    expect(fox / n).toBeLessThanOrEqual(0.55);
  });

  it('a hybrid parent never makes a recipe', () => {
    const seen = new Set<number>();
    for (let seed = 1; seed <= 500; seed++) {
      const r = combineSpecies(13, 10, createRng(seed));
      expect('recipeId' in r).toBe(false);
      expect([13, 10]).toContain(r.speciesId);
      seen.add(r.speciesId);
    }
    expect(seen.size).toBe(2);
  });
});

describe('rollBlend', () => {
  const red = fox.forms.find((f) => f.key === 'red')!.id;
  const arctic = fox.forms.find((f) => f.key === 'arctic')!.id;
  const socks = fox.patterns.find((p) => p.key === 'socks')!.id;
  const blaze = fox.patterns.find((p) => p.key === 'blaze')!.id;
  const foxRare = fox.forms.find((f) => f.rare)!.id;

  it('the child resembles both parents', () => {
    const egg = blendEgg(
      parentGenes(1, 11, { formId: red, patternId: socks }),
      parentGenes(1, 12, { formId: arctic, patternId: blaze }),
      1, 0,
    );
    let normal = 0; let redN = 0; let arcticN = 0; let pat = 0;
    const n = 4000;
    for (let i = 1; i <= n; i++) {
      const g = rollChild({ id: 'c' + i, egg: { ...egg, hatchSeed: i }, now: 5 }).genes;
      if (!isRare(1, g.formId)) {
        normal++;
        if (g.formId === red) redN++;
        if (g.formId === arctic) arcticN++;
      }
      if (g.patternId === socks || g.patternId === blaze) pat++;
    }
    expect((redN + arcticN) / normal).toBeGreaterThanOrEqual(0.7);
    expect(redN / normal).toBeGreaterThanOrEqual(0.3);
    expect(arcticN / normal).toBeGreaterThanOrEqual(0.3);
    expect(pat / n).toBeGreaterThanOrEqual(0.55);
  });

  it('a cross-species child takes a parent\'s colourway slot', () => {
    const egg = blendEgg(parentGenes(1, 21, { formId: 2 }), parentGenes(2, 22, { formId: 3 }), 1, 0);
    let normal = 0; let slot = 0;
    const n = 2000;
    for (let i = 1; i <= n; i++) {
      const g = rollChild({ id: 'c' + i, egg: { ...egg, hatchSeed: i }, now: 5 }).genes;
      expect(g.speciesId).toBe(1);
      if (isRare(1, g.formId)) continue;
      normal++;
      if (g.formId === 2 || g.formId === 3) slot++;
    }
    expect(slot / normal).toBeGreaterThanOrEqual(0.65);
  });

  it('same-species parents have twice the rare chance', () => {
    const same = blendEgg(parentGenes(1, 31, { formId: red }), parentGenes(1, 32, { formId: arctic }), 1, 0);
    const mixed = blendEgg(parentGenes(1, 31, { formId: red }), parentGenes(2, 32, { formId: 1 }), 1, 0);
    let sameRare = 0; let mixedRare = 0;
    for (let i = 1; i <= 64000; i++) {
      if (isRare(1, rollBlend({ id: 'c', egg: { ...same, hatchSeed: i }, now: 5 }).genes.formId)) sameRare++;
      if (isRare(1, rollBlend({ id: 'c', egg: { ...mixed, hatchSeed: i }, now: 5 }).genes.formId)) mixedRare++;
    }
    expect(sameRare).toBeGreaterThanOrEqual(1500);
    expect(sameRare).toBeLessThanOrEqual(2500);
    expect(mixedRare).toBeGreaterThanOrEqual(700);
    expect(mixedRare).toBeLessThanOrEqual(1300);
  });

  it('rare parents do not pass rarity on', () => {
    const egg = blendEgg(parentGenes(1, 41, { formId: foxRare }), parentGenes(1, 42, { formId: foxRare }), 1, 0);
    let rare = 0;
    const n = 5000;
    for (let i = 1; i <= n; i++) {
      if (isRare(1, rollChild({ id: 'c', egg: { ...egg, hatchSeed: i }, now: 5 }).genes.formId)) rare++;
    }
    expect(rare / n).toBeLessThan(0.05);
  });

  it('drift traits are never inherited', () => {
    const rollable = new Set(TRAITS.filter((t) => t.rollable).map((t) => t.id));
    const egg = blendEgg(parentGenes(1, 51, { traits: [AL, 3] }), parentGenes(1, 52, { traits: [CL, 4] }), 1, 0);
    let inherited = 0;
    const n = 2000;
    for (let i = 1; i <= n; i++) {
      const [t0, t1] = rollChild({ id: 'c', egg: { ...egg, hatchSeed: i }, now: 5 }).genes.traits;
      expect(t0).not.toBe(t1);
      for (const t of [t0, t1]) {
        expect(t).not.toBe(AL);
        expect(t).not.toBe(CL);
        expect(rollable.has(t)).toBe(true);
      }
      if ([t0, t1].some((t) => t === 3 || t === 4)) inherited++;
    }
    expect(inherited / n).toBeGreaterThanOrEqual(0.6);
  });

  it('parents holding only drift traits fall back to fresh distinct traits (PF9)', () => {
    const rollable = new Set(TRAITS.filter((t) => t.rollable).map((t) => t.id));
    const egg = blendEgg(parentGenes(1, 61, { traits: [AL, CL] }), parentGenes(2, 62, { traits: [AL, CL] }), 1, 0);
    const seen = new Set<number>();
    for (let i = 1; i <= 2000; i++) {
      const [t0, t1] = rollChild({ id: 'c', egg: { ...egg, hatchSeed: i }, now: 5 }).genes.traits;
      expect(t0).not.toBe(t1);
      expect(rollable.has(t0)).toBe(true);
      expect(rollable.has(t1)).toBe(true);
      seen.add(t0).add(t1);
    }
    expect(seen.size).toBe(rollable.size);
  });

  it('a one-trait pool still gives two distinct traits (PF9)', () => {
    const egg = blendEgg(parentGenes(1, 71, { traits: [AL, 3] }), parentGenes(1, 72, { traits: [3, CL] }), 1, 0);
    let brave = 0;
    for (let i = 1; i <= 2000; i++) {
      const [t0, t1] = rollChild({ id: 'c', egg: { ...egg, hatchSeed: i }, now: 5 }).genes.traits;
      expect(t0).not.toBe(t1);
      expect([t0, t1]).not.toContain(AL);
      expect([t0, t1]).not.toContain(CL);
      if (t0 === 3 || t1 === 3) brave++;
    }
    expect(brave).toBeGreaterThan(1000);
  });

  it('a hybrid egg hatches the hybrid', () => {
    const ember = getSpecies(13)!;
    for (let i = 1; i <= 500; i++) {
      const egg = blendEgg(parentGenes(1, 81), parentGenes(10, 82), 13, i);
      const g = rollChild({ id: 'c', egg, now: 5 }).genes;
      expect(g.speciesId).toBe(13);
      expect(ember.forms.some((f) => f.id === g.formId)).toBe(true);
      expect(ember.patterns.some((p) => p.id === g.patternId)).toBe(true);
    }
  });

  it('lineage holds both parents and origin comes from the egg', () => {
    const egg = blendEgg(parentGenes(1, 91), parentGenes(2, 92), 2, 1234);
    egg.origin = { coopId: 'beefbeef', coopName: 'Far Coop', how: 'egg' };
    const child = rollChild({ id: 'kid00000kid', egg, now: 42 });
    expect(child.lineage).toEqual([egg.parents[0]!.ref, egg.parents[1]!.ref]);
    expect(child.origin).toEqual(egg.origin);
    expect(child.seed).toBe(1234);
    expect(child.bornAt).toBe(42);
    expect(child.genes.speciesId).toBe(2);
    expect(child).toEqual(rollBlend({ id: 'kid00000kid', egg, now: 42 }));
  });

  it('invariants hold over 2,000 blended seeds', () => {
    const rollable = new Set(TRAITS.filter((t) => t.rollable).map((t) => t.id));
    const basic = new Set(FOODS.filter((f) => f.basic).map((f) => f.id));
    const pairs: [number, number, number][] = [[1, 1, 1], [1, 2, 2], [1, 10, 13], [13, 4, 4], [3, 4, 14]];
    for (let seed = 1; seed <= 2000; seed++) {
      const [sa, sb, s] = pairs[seed % pairs.length]!;
      const egg = blendEgg(parentGenes(sa, seed, { traits: [AL, CL] }), parentGenes(sb, seed + 7), s, seed);
      const pet = rollChild({ id: 'c', egg, now: 1000 });
      const g = pet.genes;
      const sp = getSpecies(s)!;
      expect(g.speciesId).toBe(s);
      expect(g.traits[0]).not.toBe(g.traits[1]);
      expect(rollable.has(g.traits[0])).toBe(true);
      expect(rollable.has(g.traits[1])).toBe(true);
      expect(g.favFood).not.toBe(g.hatedFood);
      expect(basic.has(g.favFood)).toBe(false);
      expect(basic.has(g.hatedFood)).toBe(false);
      for (const v of Object.values(pet.stats)) {
        expect(v).toBeGreaterThanOrEqual(10);
        expect(v).toBeLessThanOrEqual(40);
      }
      expect(sp.forms.some((f) => f.id === g.formId)).toBe(true);
      expect(sp.patterns.some((p) => p.id === g.patternId)).toBe(true);
      expect(['small', 'normal', 'chonky']).toContain(g.size);
      expect(pet.stage).toBe('baby');
      expect(pet.coopAgeMs).toBe(0);
      expect(pet.careScore).toBe(0);
      expect(sanitizeName(pet.name, 12)).toBe(pet.name);
    }
  });

  it('rollBlend refuses anything but two parents', () => {
    const egg = blendEgg(parentGenes(1, 1), parentGenes(1, 2), 1, 3);
    expect(() => rollBlend({ id: 'c', egg: { ...egg, parents: egg.parents.slice(0, 1) }, now: 5 })).toThrow();
    expect(() => rollBlend({ id: 'c', egg: { ...egg, parents: [...egg.parents, egg.parents[0]!] }, now: 5 })).toThrow();
  });

  it('three or more parents roll as before from the first and never throw (PF9)', () => {
    for (let i = 1; i <= 50; i++) {
      const one = oneParentEggFor(i);
      const extra = blendEgg(parentGenes(2, i), parentGenes(3, i), 1, 0).parents;
      const many: Egg = { ...one, parents: [...one.parents, ...extra] };
      const kid = rollChild({ id: 'k' + i, egg: many, now: 9 });
      expect(kid).toEqual({ ...rollChild({ id: 'k' + i, egg: one, now: 9 }), lineage: many.parents.map((p) => p.ref) });
    }
  });
});

function oneParentEggFor(i: number): Egg {
  const parent = rollPet({ ...base, speciesId: 1, seed: 100 + i });
  return {
    id: 'e' + i, speciesId: 1, hatchSeed: i * 31, origin, incubating: false, arrivedAt: 0,
    parents: [{ genes: parent.genes, ref: { shortId: shortIdOf(parent.id), speciesId: 1, name: parent.name } }],
  };
}
