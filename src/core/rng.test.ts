import { describe, expect, it } from 'vitest';
import { createRng } from './rng';

const seq = (seed: number) => {
  const r = createRng(seed);
  return Array.from({ length: 10 }, () => r.next());
};

describe('rng', () => {
  it('createRng is deterministic', () => {
    expect(seq(42)).toEqual(seq(42));
    expect(seq(43)).not.toEqual(seq(42));
  });
  it('int stays in range and covers it', () => {
    const r = createRng(1);
    const seen = new Set<number>();
    for (let i = 0; i < 10000; i++) {
      const v = r.int(6);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(5);
      seen.add(v);
    }
    expect(seen.size).toBe(6);
  });
  it('weighted ignores zero weights', () => {
    const r = createRng(5);
    for (let i = 0; i < 100; i++) expect(r.weighted([['a', 0], ['b', 1]] as const)).toBe('b');
  });
  it('chance(0) is always false; chance(1) is always true', () => {
    const r = createRng(9);
    for (let i = 0; i < 200; i++) {
      expect(r.chance(0)).toBe(false);
      expect(r.chance(1)).toBe(true);
    }
  });
});
