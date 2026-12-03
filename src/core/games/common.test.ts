import { describe, expect, it } from 'vitest';
import { TRAITS } from '../../data';
import { testEnv } from '../env';
import type { Pet } from '../types';
import { clampDt, endState, gameTier, giveUpAt, lerp, newSession, playEffects, slices } from './common';

const tid = (key: string): number => TRAITS.find((t) => t.key === key)!.id;

function petWith(a: string, b: string): Pet {
  return {
    id: '0123456789ab', name: 'Pip', seed: 1,
    genes: {
      speciesId: 1, formId: 1, patternId: 0, size: 'normal', traits: [tid(a), tid(b)],
      favFood: 1, hatedFood: 2, favGame: 1, fear: 1, habit: 1, speech: 1, quirk: 1,
    },
    stats: { brawn: 50, speed: 50, wits: 50, charm: 50 },
    stage: 'adult', bornAt: 0, coopAgeMs: 0, careScore: 0,
    origin: { coopId: 'aaaaaaaa', coopName: 'Home', how: 'copy' }, lineage: [],
  };
}
const PLAIN = petWith('greedy', 'cheerful');

describe('gameTier', () => {
  it('maps scores to tiers at the thresholds', () => {
    expect(gameTier(1, 11)).toBe(0);
    expect(gameTier(1, 12)).toBe(1);
    expect(gameTier(1, 22)).toBe(2);
    expect(gameTier(3, 63)).toBe(1);
    expect(gameTier(3, 64)).toBe(2);
  });
  it('throws on an unknown game', () => {
    expect(() => gameTier(9, 10)).toThrow();
  });
});

describe('giveUpAt', () => {
  it('is null for a pet without lazy or sleepy', () => {
    for (let s = 0; s < 200; s++) expect(giveUpAt(PLAIN, s, 30_000)).toBeNull();
  });
  it('a lazy pet gives up in about half of games, between 50% and 80% of the way through', () => {
    const lazy = petWith('lazy', 'greedy');
    let n = 0;
    for (let s = 0; s < 2000; s++) {
      const at = giveUpAt(lazy, s, 30_000);
      if (at === null) continue;
      n++;
      expect(at).toBeGreaterThanOrEqual(15_000);
      expect(at).toBeLessThanOrEqual(24_000);
    }
    expect(n / 2000).toBeGreaterThanOrEqual(0.45);
    expect(n / 2000).toBeLessThanOrEqual(0.55);
  });
  it('is deterministic for the seed', () => {
    const lazy = petWith('lazy', 'greedy');
    for (let s = 0; s < 50; s++) expect(giveUpAt(lazy, s, 30_000)).toBe(giveUpAt(lazy, s, 30_000));
  });
});

describe('playEffects', () => {
  it('merges two traits', () => {
    expect(playEffects(petWith('lazy', 'sleepy')).giveUpChance).toBe(0.5);
    expect(playEffects(petWith('playful', 'grumpy')).funBonus).toBe(0);
    expect(playEffects(petWith('energetic', 'greedy')).energyMul).toBe(0.5);
    expect(playEffects(petWith('aloof', 'lazy'))).toEqual({ giveUpChance: 0.5, funBonus: -5, energyMul: 1 });
    expect(playEffects(petWith('clingy', 'playful')).funBonus).toBe(20);
    expect(playEffects(PLAIN)).toEqual({ giveUpChance: 0, funBonus: 0, energyMul: 1 });
  });
});

describe('time helpers', () => {
  it('clampDt', () => {
    expect(clampDt(-5)).toBe(0);
    expect(clampDt(NaN)).toBe(0);
    expect(clampDt(16)).toBe(16);
    expect(clampDt(10_000)).toBe(100);
  });
  it('slices sum to the clamped dt with every part at most 20', () => {
    for (const dt of [100, 16, 7, 10_000]) {
      const parts = slices(dt);
      expect(parts.reduce((a, b) => a + b, 0)).toBeCloseTo(clampDt(dt), 9);
      for (const p of parts) expect(p).toBeLessThanOrEqual(20);
    }
    expect(slices(NaN)).toEqual([]);
  });
  it('lerp', () => {
    expect(lerp(10, 20, 0)).toBe(10);
    expect(lerp(10, 20, 0.5)).toBe(15);
    expect(lerp(900, 450, 1)).toBe(450);
  });
  it('endState', () => {
    expect(endState(10, 20, 30)).toEqual({ done: false, gaveUp: false });
    expect(endState(20, 20, 30)).toEqual({ done: true, gaveUp: true });
    expect(endState(30, 30, 30)).toEqual({ done: true, gaveUp: false });
  });
});

describe('newSession', () => {
  it('gives a 12-hex id and a u32 seed; two calls differ', () => {
    const env = testEnv(0, 7);
    const a = newSession(env);
    const b = newSession(env);
    expect(a.sessionId).toMatch(/^[0-9a-f]{12}$/);
    expect(Number.isInteger(a.seed) && a.seed >= 0 && a.seed <= 0xffffffff).toBe(true);
    expect(a).not.toEqual(b);
  });
});
