import { describe, expect, it } from 'vitest';
import { DISHES, FOODS, GATHER_DROPS, KITCHEN_GAMES, KITCHEN_TUNING, getDish } from './index';

describe('kitchen data', () => {
  it('DISHES match the spec rows', () => {
    expect(DISHES.slice(0, 7).map((d) => [d.id, d.key, d.ingredients, d.hearty])).toEqual([
      [1, 'berry-tart', { 1: 2, 3: 1 }, false],
      [2, 'fish-crisp', { 2: 2, 8: 1 }, false],
      [3, 'mushroom-pie', { 9: 2, 4: 1 }, false],
      [4, 'sea-salad', { 8: 1, 9: 1, 1: 1 }, false],
      [5, 'starfruit-jelly', { 10: 1, 3: 1, 1: 1 }, false],
      [6, 'ember-stew', { 6: 1, 2: 1, 9: 1 }, true],
      [7, 'cloud-cake', { 7: 1, 5: 1, 3: 1 }, true],
    ]);
    expect(getDish(3)?.name).toBe('Mushroom Pie');
    expect(getDish(99)).toBeUndefined();
  });

  it('every ingredient is a non-basic food', () => {
    const nonBasic = FOODS.filter((f) => !f.basic).map((f) => f.id);
    for (const d of DISHES) for (const id of Object.keys(d.ingredients)) expect(nonBasic, d.key).toContain(Number(id));
  });

  it('the hearty dishes are exactly 6 and 7, each with an expedition-only ingredient', () => {
    expect(DISHES.filter((d) => d.hearty).map((d) => d.id)).toEqual([6, 7]);
    for (const d of DISHES.filter((x) => x.hearty)) {
      expect(Object.keys(d.ingredients).some((id) => [5, 6, 7].includes(Number(id))), d.key).toBe(true);
    }
  });

  it('gathering never drops the expedition-only foods', () => {
    for (const drops of Object.values(GATHER_DROPS)) for (const [id] of drops) expect([5, 6, 7]).not.toContain(id);
  });

  it('KITCHEN_GAMES ids are 1..4 and each has tuning', () => {
    expect(KITCHEN_GAMES.map((g) => g.id)).toEqual([1, 2, 3, 4]);
    for (const g of KITCHEN_GAMES) expect(KITCHEN_TUNING[g.key].durationMs, g.key).toBeGreaterThan(0);
  });
});
