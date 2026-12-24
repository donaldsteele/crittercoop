import { expect, test } from 'vitest';
import { DECOR } from '../data/decor';
import { newCoop } from './coop';
import { addDecor, decorOwned, decorPlaced, decorSpare, ownedDecor, yardPlacements } from './decor';
import { testEnv } from './env';
import { T0 } from './trinketFixtures';
import type { CoopState } from './types';

function base(over: Partial<CoopState> = {}): CoopState {
  const r = newCoop('K', testEnv(T0, 1));
  if (!r.ok) throw new Error(r.error);
  return { ...r.coop, ...over };
}

test('decorOwned counts the implicit starter copy plus found copies; unknown ids own 0', () => {
  const c = base({ decor: { 1: 2, 4: 3, 99: 5, 0: 1 } });
  expect(decorOwned(base(), 1)).toBe(1);
  expect(decorOwned(base(), 2)).toBe(1);
  expect(decorOwned(base(), 4)).toBe(0);
  expect(decorOwned(c, 1)).toBe(3);
  expect(decorOwned(c, 4)).toBe(3);
  expect(decorOwned(c, 99)).toBe(0);
  expect(decorOwned(c, 0)).toBe(0);
  expect(decorOwned(addDecor(base(), 6, 2), 6)).toBe(2);
  expect(addDecor(addDecor(base(), 6, 2), 6, 1).decor).toEqual({ 6: 3 });
});

test('yardPlacements keeps slot order and drops unknown ids, a ground piece in a hilltop spot and copies beyond those owned (first spots win)', () => {
  const c = base({ decor: { 6: 1, 4: 2 }, yard: { 9: 4, 0: 1, 1: 6, 2: 99, 3: 1, 4: 4, 5: 4, 6: 2, 7: 6 } });
  expect(yardPlacements(c)).toEqual([
    { slot: 1, decorId: 6 }, { slot: 3, decorId: 1 }, { slot: 4, decorId: 4 }, { slot: 5, decorId: 4 }, { slot: 6, decorId: 2 },
  ]);
  expect(decorPlaced(c, 4)).toBe(2);
  expect(decorPlaced(c, 1)).toBe(1);
  expect(decorPlaced(c, 6)).toBe(1);
  expect(decorPlaced(c, 99)).toBe(0);
  expect(yardPlacements(base())).toEqual([]);
});

test('decorSpare never counts a starter copy or a placed copy', () => {
  expect(decorSpare(base(), 1)).toBe(0);
  const c = base({ decor: { 1: 2, 4: 3 }, yard: { 2: 1, 3: 1, 4: 4 } });
  // 3 Flower Pots owned (the starter and 2 found), 2 placed: 1 found copy is spare.
  expect(decorSpare(c, 1)).toBe(1);
  expect(decorSpare(base({ decor: { 1: 2 }, yard: { 2: 1, 3: 1, 4: 1 } }), 1)).toBe(0);
  expect(decorSpare(base({ decor: { 1: 2 } }), 1)).toBe(2);
  expect(decorSpare(c, 4)).toBe(2);
  expect(decorSpare(c, 99)).toBe(0);
  expect(decorSpare(base({ decor: { 99: 4 } }), 99)).toBe(0);
});

test('ownedDecor lists starters for a new coop with left 1 each', () => {
  expect(ownedDecor(base()).map((o) => [o.def.id, o.owned, o.left])).toEqual([[1, 1, 1], [2, 1, 1], [3, 1, 1]]);
  const c = base({ decor: { 12: 2, 4: 1, 99: 3 }, yard: { 2: 4, 3: 12, 4: 1 } });
  expect(ownedDecor(c).map((o) => [o.def.id, o.owned, o.left])).toEqual([[1, 1, 0], [2, 1, 1], [3, 1, 1], [4, 1, 0], [12, 2, 1]]);
  expect(ownedDecor(c)[0]!.def).toBe(DECOR[0]);
});

test('addDecor adds only a positive whole count: 0, -1, 1.5, NaN and Infinity leave the coop as it was', () => {
  const c = base({ decor: { 6: 1 } });
  for (const n of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) expect(addDecor(c, 6, n)).toBe(c);
  expect(addDecor(base(), 6, 0)).not.toHaveProperty('decor');
  expect(addDecor(c, 6, 1).decor).toEqual({ 6: 2 });
  expect(addDecor(c, 12, 3).decor).toEqual({ 6: 1, 12: 3 });
});
