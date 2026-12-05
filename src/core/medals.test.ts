import { describe, expect, it } from 'vitest';
import { GAME_TUNING } from '../data';
import { gameTier } from './games/common';
import { noteBest, petMedal, petMedalCount } from './medals';
import type { PetLife } from './types';

const tierOf = (s: number) => (s >= 20 ? 2 : s >= 10 ? 1 : 0) as 0 | 1 | 2;
const life = (best?: Record<number, number>): PetLife => ({
  needs: { hunger: 50, fun: 50, energy: 50 }, place: 'coop', updatedAt: 0, lastCareAt: 0, sleeping: false,
  ...(best ? { best } : {}),
});

describe('noteBest', () => {
  it('stores nothing for a score of 0', () => {
    const r = noteBest(0, 0, tierOf);
    expect(r.best).toBe(0);
    expect(r.report).toEqual({ score: 0, isNew: false, medal: 'none', medalUp: false });
  });
  it('a higher score is new, an equal or lower one is not', () => {
    expect(noteBest(5, 7, tierOf).report.isNew).toBe(true);
    expect(noteBest(5, 7, tierOf).best).toBe(7);
    expect(noteBest(7, 7, tierOf).report.isNew).toBe(false);
    const low = noteBest(7, 3, tierOf);
    expect(low.best).toBe(7);
    expect(low.report.score).toBe(7);
  });
  it('medalUp only when a threshold is crossed', () => {
    expect(noteBest(5, 9, tierOf).report.medalUp).toBe(false);
    expect(noteBest(9, 10, tierOf).report).toMatchObject({ medal: 'silver', medalUp: true });
    expect(noteBest(10, 15, tierOf).report.medalUp).toBe(false);
    expect(noteBest(15, 20, tierOf).report).toMatchObject({ medal: 'gold', medalUp: true });
  });
});

describe('petMedal', () => {
  it('is none for an unknown game id without throwing', () => {
    expect(petMedal(life({ 99: 5 }), 99)).toBe('none');
  });
  it('follows the game tiers', () => {
    const [t1, t2] = GAME_TUNING.match.tiers;
    expect(petMedal(life(), 3)).toBe('none');
    expect(petMedal(life({ 3: t1 }), 3)).toBe('silver');
    expect(petMedal(life({ 3: t2 }), 3)).toBe('gold');
    expect(gameTier(3, t2)).toBe(2);
  });
  it('counts medals', () => {
    const [t1] = GAME_TUNING.match.tiers;
    expect(petMedalCount(life({ 3: t1, 99: 5 }))).toBe(1);
  });
});
