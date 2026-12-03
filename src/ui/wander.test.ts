import { describe, expect, it } from 'vitest';
import { createRng } from '../core/rng';
import { wanderX } from './wander';

describe('wanderX', () => {
  it('wanderX is deterministic and stays in bounds', () => {
    const rng = createRng(7);
    for (let i = 0; i < 1000; i++) {
      const seed = rng.int(2 ** 31);
      const tMs = Date.UTC(2026, 11, 2) + rng.int(1e9);
      const width = 32 + rng.int(400);
      const spriteW = 16 * (1 + rng.int(3));
      const x = wanderX(seed, tMs, width, spriteW);
      expect(wanderX(seed, tMs, width, spriteW)).toBe(x);
      expect(Number.isInteger(x)).toBe(true);
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(Math.max(0, width - spriteW));
    }
  });

  it('a pet moves over time and different seeds spread out', () => {
    const t = Date.UTC(2026, 11, 2);
    const xs = new Set<number>();
    for (let s = 0; s < 60; s += 1) xs.add(wanderX(1234, t + s * 1000, 180, 32));
    expect(xs.size).toBeGreaterThan(5);
    const starts = new Set([1, 2, 3, 4].map((seed) => wanderX(seed * 99991, t, 180, 32)));
    expect(starts.size).toBeGreaterThan(1);
  });

  it('a sprite wider than the scene stays at 0', () => {
    expect(wanderX(5, 1000, 20, 32)).toBe(0);
  });
});
