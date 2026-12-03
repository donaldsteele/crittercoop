import { describe, expect, it } from 'vitest';
import { RECIPES, SPECIES, findRecipe, getSpecies, isHybrid } from './index';

describe('recipes', () => {
  it('findRecipe is unordered', () => {
    expect(findRecipe(1, 10)).toMatchObject({ id: 1, hybrid: 13 });
    expect(findRecipe(10, 1)).toMatchObject({ id: 1, hybrid: 13 });
    for (const r of RECIPES) {
      expect(findRecipe(r.a, r.b), r.key).toBe(r);
      expect(findRecipe(r.b, r.a), r.key).toBe(r);
    }
  });

  it('no recipe for a same-species pair, an unlisted pair, or a hybrid', () => {
    expect(findRecipe(1, 1)).toBeUndefined();
    expect(findRecipe(1, 2)).toBeUndefined();
    expect(findRecipe(13, 10)).toBeUndefined();
    expect(findRecipe(10, 13)).toBeUndefined();
  });

  it('every recipe joins two base species into a hybrid', () => {
    expect(RECIPES).toHaveLength(8);
    for (const r of RECIPES) {
      expect(r.a, r.key).toBeLessThan(r.b);
      expect(getSpecies(r.a)?.kind, `${r.key} a`).not.toBe('hybrid');
      expect(getSpecies(r.b)?.kind, `${r.key} b`).not.toBe('hybrid');
      expect(getSpecies(r.a), `${r.key} a`).toBeDefined();
      expect(getSpecies(r.b), `${r.key} b`).toBeDefined();
      expect(getSpecies(r.hybrid)?.kind, `${r.key} hybrid`).toBe('hybrid');
      expect(r.key, r.key).toBe(`${getSpecies(r.a)!.key}-${getSpecies(r.b)!.key}`);
    }
  });

  it('each hybrid has exactly one recipe, and every base species is in one or two', () => {
    const hybrids = SPECIES.filter((s) => s.kind === 'hybrid');
    expect(hybrids.map((s) => s.id)).toEqual([13, 14, 15, 16, 17, 18, 19, 20]);
    for (const h of hybrids) expect(RECIPES.filter((r) => r.hybrid === h.id), h.key).toHaveLength(1);
    for (const s of SPECIES.filter((d) => d.kind !== 'hybrid')) {
      const n = RECIPES.filter((r) => r.a === s.id || r.b === s.id).length;
      expect(n >= 1 && n <= 2, `${s.key} is in ${n} recipes`).toBe(true);
    }
  });

  it('isHybrid', () => {
    expect(isHybrid(13)).toBe(true);
    expect(isHybrid(20)).toBe(true);
    expect(isHybrid(1)).toBe(false);
    expect(isHybrid(200)).toBe(false);
  });
});
