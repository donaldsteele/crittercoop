import { expect, test } from 'vitest';
import { newCoop, withEntry } from './coop';
import { placeDecor } from './decorOps';
import { testEnv } from './env';
import { entry, T0 } from './trinketFixtures';
import type { CoopState, PetEntry } from './types';

const DAY = 86_400_000;
const pet = (id: string, life: Partial<PetEntry['life']> = {}): PetEntry => {
  const e = entry();
  return { pet: { ...e.pet, id }, life: { ...e.life, ...life } };
};
const HOME = 'aaaaaaaaaaaa0001', HOME2 = 'aaaaaaaaaaaa0002', AWAY = 'aaaaaaaaaaaa0003', MEADOW = 'aaaaaaaaaaaa0004', GONE = 'aaaaaaaaaaaa0005';
function base(over: Partial<CoopState> = {}): CoopState {
  const r = newCoop('K', testEnv(T0, 1));
  if (!r.ok) throw new Error(r.error);
  let c: CoopState = { ...r.coop, pets: {}, ...over };
  for (const e of [pet(HOME), pet(HOME2), pet(AWAY, { away: { kind: 'explore' } as never }), pet(MEADOW, { place: 'meadow' }), pet(GONE, { ranAwayAt: T0 - 5 })]) c = withEntry(c, e);
  return c;
}
const ok = (r: ReturnType<typeof placeDecor>): CoopState => {
  if (!r.ok) throw new Error(r.error);
  return r.coop;
};

test('placeDecor places, swaps (the old piece is free again), empties, and returns the coop itself for a no-op', () => {
  const c0 = base();
  let c = ok(placeDecor(c0, 2, 1, T0));
  expect(c.yard).toEqual({ 2: 1 });
  expect(placeDecor(c, 3, 1, T0)).toEqual({ ok: false, error: 'no-decor' });
  c = ok(placeDecor(c, 2, 2, T0));
  expect(c.yard).toEqual({ 2: 2 });
  c = ok(placeDecor(c, 3, 1, T0));
  expect(c.yard).toEqual({ 2: 2, 3: 1 });
  const same = placeDecor(c, 3, 1, T0);
  expect(same.ok && same.coop).toBe(c);
  c = ok(placeDecor(c, 2, null, T0));
  expect(c.yard).toEqual({ 3: 1 });
  const empty = placeDecor(c, 2, null, T0);
  expect(empty.ok && empty.coop).toBe(c);
  c = ok(placeDecor(c, 3, null, T0));
  expect(c).not.toHaveProperty('yard');
  const none = placeDecor(c0, 5, null, T0);
  expect(none.ok && none.coop).toBe(c0);
  expect(c0).not.toHaveProperty('yard');
  // A found Kite on the hilltop.
  c = ok(placeDecor(base({ decor: { 6: 1 } }), 0, 6, T0));
  expect(c.yard).toEqual({ 0: 6 });
});

test('placeDecor refuses bad-slot (-1, 10, 1.5), no-decor (unknown, none left) and wrong-spot', () => {
  const c = base();
  for (const slot of [-1, 10, 1.5, NaN]) expect(placeDecor(c, slot, 1, T0)).toEqual({ ok: false, error: 'bad-slot' });
  expect(placeDecor(c, -1, null, T0)).toEqual({ ok: false, error: 'bad-slot' });
  expect(placeDecor(c, 2, 99, T0)).toEqual({ ok: false, error: 'no-decor' });
  expect(placeDecor(c, 2, 4, T0)).toEqual({ ok: false, error: 'no-decor' });
  expect(placeDecor(ok(placeDecor(c, 2, 3, T0)), 4, 3, T0)).toEqual({ ok: false, error: 'no-decor' });
  expect(placeDecor(c, 0, 1, T0)).toEqual({ ok: false, error: 'wrong-spot' });
  expect(placeDecor(base({ decor: { 6: 1 } }), 5, 6, T0)).toEqual({ ok: false, error: 'wrong-spot' });
  expect(c).not.toHaveProperty('yard');
});

test('the first placement of an id writes k 19 to home coop pets only, not to pets away, in the meadow or run away; placing it again writes nothing', () => {
  let c = ok(placeDecor(base(), 2, 1, T0));
  expect(c.decorUsed).toEqual([1]);
  for (const id of [HOME, HOME2]) expect(c.pets[id]!.life.diary).toEqual([{ at: T0, k: 19, a: 1 }]);
  for (const id of [AWAY, MEADOW, GONE]) expect(c.pets[id]!.life.diary).toBeUndefined();
  c = ok(placeDecor(c, 2, null, T0 + 2 * DAY));
  const again = ok(placeDecor(c, 4, 1, T0 + 2 * DAY));
  expect(again.decorUsed).toEqual([1]);
  expect(again.pets).toBe(c.pets);
  const third = ok(placeDecor(again, 5, 3, T0 + 2 * DAY));
  expect(third.decorUsed).toEqual([1, 3]);
  expect(ok(placeDecor(third, 6, 2, T0 + 2 * DAY)).decorUsed).toEqual([1, 2, 3]);
});

test('two different first placements on one UTC day merge into one k 19 entry with n 2; the next day writes a new one', () => {
  let c = ok(placeDecor(base(), 2, 3, T0));
  c = ok(placeDecor(c, 3, 2, T0 + 60_000));
  expect(c.pets[HOME]!.life.diary).toEqual([{ at: T0, k: 19, a: 3, n: 2 }]);
  c = ok(placeDecor(c, 4, 1, T0 + DAY));
  expect(c.pets[HOME]!.life.diary).toEqual([{ at: T0, k: 19, a: 3, n: 2 }, { at: T0 + DAY, k: 19, a: 1 }]);
});

test('placeDecor never changes needs, updatedAt, tally, goals or festival', () => {
  const c0 = base({ tally: { pat: 3 }, goals: { day: 1, items: [{ id: 1, n: 0 }] }, festival: { week: 5, steps: [1, 0, 0] } });
  const c = ok(placeDecor(c0, 2, 1, T0 + 5 * DAY));
  expect(c.tally).toBe(c0.tally);
  expect(c.goals).toBe(c0.goals);
  expect(c.festival).toBe(c0.festival);
  for (const [id, e] of Object.entries(c.pets)) {
    const { diary: _d, ...life } = e.life;
    expect(life).toEqual(c0.pets[id]!.life);
    expect(e.pet).toBe(c0.pets[id]!.pet);
  }
});
