import { describe, expect, it } from 'vitest';
import { TUNING } from '../data';
import { carePet, newCoop, withEntry } from './coop';
import { dayIndex } from './day';
import { testEnv } from './env';
import { advance } from './needs';
import { feedTreat } from './kitchen';
import { collectGift, giftReady, meadowVisit, tuckIn } from './bondOps';
import { addBond } from './bond';
import { FOODS } from "../data";
import type { CoopState, Genes, Needs, Pet, PetEntry } from './types';

const T0 = Date.UTC(2026, 11, 5, 10, 0, 0);
const DAY = 86_400_000;
const ID = 'abcdef0123456789';

function entry(over: { needs?: Partial<Needs>; sleeping?: boolean; place?: 'coop' | 'meadow'; bond?: PetEntry['life']['bond'] } = {}): PetEntry {
  const genes: Genes = {
    speciesId: 1, formId: 0, patternId: 0, size: 'normal', traits: [0, 0], favFood: 9, hatedFood: 8,
    favGame: 0, fear: 0, habit: 0, speech: 1, quirk: 1,
  };
  const pet: Pet = {
    id: ID, name: 'Pip', seed: 1, genes, stats: { brawn: 1, speed: 1, wits: 1, charm: 1 },
    stage: 'baby', bornAt: T0, coopAgeMs: 0, careScore: 0,
    origin: { coopId: 'c0ffee00', coopName: 'Test', how: 'hatched' }, lineage: [],
  };
  return {
    pet,
    life: {
      needs: { hunger: 60, fun: 40, energy: 30, ...over.needs },
      place: over.place ?? 'coop', updatedAt: T0, lastCareAt: T0 - 1, sleeping: over.sleeping ?? false,
      ...(over.bond ? { bond: over.bond } : {}),
    },
  };
}

function coopWith(e: PetEntry): CoopState {
  const r = newCoop('K', testEnv(T0, 1));
  if (!r.ok) throw new Error(r.error);
  return withEntry(r.coop, e);
}
const pet = (c: CoopState): PetEntry => c.pets[ID]!;

describe('tuckIn', () => {
  it('sets tucked and adds bondTuck Bond to a sleeping pet', () => {
    const r = tuckIn(coopWith(entry({ sleeping: true })), ID, testEnv(T0, 1));
    if (!r.ok) throw new Error(r.error);
    expect(pet(r.coop).life.bond).toMatchObject({ value: TUNING.bondTuck, tucked: true });
  });
  it('fails a second time, for an awake pet and for an unknown pet', () => {
    const env = testEnv(T0, 1);
    const first = tuckIn(coopWith(entry({ sleeping: true })), ID, env);
    if (!first.ok) throw new Error(first.error);
    expect(tuckIn(first.coop, ID, env)).toEqual({ ok: false, error: 'already-tucked' });
    expect(tuckIn(coopWith(entry()), ID, env)).toEqual({ ok: false, error: 'not-asleep' });
    expect(tuckIn(coopWith(entry()), 'nope', env)).toEqual({ ok: false, error: 'no-pet' });
  });
  it('still tucks when the daily Bond cap is spent', () => {
    const e = entry({ sleeping: true, bond: { value: 10, day: dayIndex(T0), gained: TUNING.bondPerDay } });
    const r = tuckIn(coopWith(e), ID, testEnv(T0, 1));
    if (!r.ok) throw new Error(r.error);
    expect(pet(r.coop).life.bond).toMatchObject({ value: 10, tucked: true });
  });
});

describe('well rested', () => {
  const tucked = (): CoopState => {
    const r = tuckIn(coopWith(entry({ sleeping: true })), ID, testEnv(T0, 1));
    if (!r.ok) throw new Error(r.error);
    return r.coop;
  };
  it('a manual wake adds wellRestedFun Fun and clears tucked', () => {
    const r = carePet(tucked(), ID, 'rest', testEnv(T0 + 1000, 1));
    if (!r.ok) throw new Error(r.error);
    expect(pet(r.coop).life.sleeping).toBe(false);
    expect(pet(r.coop).life.needs.fun).toBe(40 + TUNING.wellRestedFun);
    expect(pet(r.coop).life.bond!.tucked).toBeFalsy();
  });
  it('clamps Fun at 100', () => {
    const c = tucked();
    const e = pet(c);
    const r = carePet(withEntry(c, { ...e, life: { ...e.life, needs: { ...e.life.needs, fun: 95 } } }), ID, 'rest', testEnv(T0 + 1000, 1));
    if (!r.ok) throw new Error(r.error);
    expect(pet(r.coop).life.needs.fun).toBe(100);
  });
  it('the auto wake when Energy fills adds it too', () => {
    const at = T0 + Math.ceil(70 / TUNING.sleepEnergyPerHour) * 3_600_000 + 1;
    const woke = advance(pet(tucked()), at);
    const plain = advance(entry({ sleeping: true }), at);
    expect(woke.life.sleeping).toBe(false);
    expect(woke.life.bond!.tucked).toBeFalsy();
    expect(woke.life.needs.fun - plain.life.needs.fun).toBeCloseTo(TUNING.wellRestedFun, 5);
  });
  it('an untucked wake adds nothing', () => {
    const r = carePet(coopWith(entry({ sleeping: true })), ID, 'rest', testEnv(T0 + 1000, 1));
    if (!r.ok) throw new Error(r.error);
    expect(pet(r.coop).life.needs.fun).toBe(40);
  });
  it('the treat wake adds it too', () => {
    const c = { ...tucked(), treats: { 1: 1 } };
    const r = feedTreat(c, ID, 1, testEnv(T0 + 1000, 1));
    if (!r.ok) throw new Error(r.error);
    expect(pet(r.coop).life.sleeping).toBe(false);
    expect(pet(r.coop).life.needs.fun).toBe(40 + TUNING.treatFun + TUNING.wellRestedFun);
    expect(pet(r.coop).life.bond!.tucked).toBeFalsy();
  });
});

describe('meadowVisit', () => {
  const meadow = (): CoopState => coopWith(entry({ place: 'meadow' }));
  it('adds bondVisit Bond, leaves needs alone, and refuses a repeat of the same action', () => {
    const env = testEnv(T0, 1);
    const c = meadow();
    const r = meadowVisit(c, ID, 'pat', env);
    if (!r.ok) throw new Error(r.error);
    expect(pet(r.coop).life.bond).toMatchObject({ value: TUNING.bondVisit, visits: 1 });
    expect(pet(r.coop).life.needs).toEqual(pet(c).life.needs);
    expect(pet(r.coop).pet).toEqual(pet(c).pet);
    expect(meadowVisit(r.coop, ID, 'pat', env)).toEqual({ ok: false, error: 'visited' });
    const b = meadowVisit(r.coop, ID, 'brush', env);
    if (!b.ok) throw new Error(b.error);
    const ball = meadowVisit(b.coop, ID, 'ball', env);
    if (!ball.ok) throw new Error(ball.error);
    expect(pet(ball.coop).life.bond!.visits).toBe(7);
  });
  it('counts a pat and a ball for goals, a brush for nothing, and a refused repeat not at all', () => {
    const env = testEnv(T0, 1);
    const c: CoopState = { ...meadow(), goals: { day: dayIndex(T0), items: [{ id: 4, n: 0 }, { id: 5, n: 0 }, { id: 1, n: 0 }] } };
    const counts = (r: ReturnType<typeof meadowVisit>): number[] => {
      if (!r.ok) throw new Error(r.error);
      return r.coop.goals!.items.map((i) => i.n);
    };
    const pat = meadowVisit(c, ID, 'pat', env);
    expect(counts(pat)).toEqual([1, 0, 0]);
    expect(counts(meadowVisit(c, ID, 'ball', env))).toEqual([0, 1, 0]);
    expect(counts(meadowVisit(c, ID, 'brush', env))).toEqual([0, 0, 0]);
    expect(meadowVisit(pat.ok ? pat.coop : c, ID, 'pat', env)).toEqual({ ok: false, error: 'visited' });
  });
  it('works again the next day', () => {
    const r = meadowVisit(meadow(), ID, 'pat', testEnv(T0, 1));
    if (!r.ok) throw new Error(r.error);
    const next = meadowVisit(r.coop, ID, 'pat', testEnv(T0 + DAY, 1));
    if (!next.ok) throw new Error(next.error);
    expect(pet(next.coop).life.bond!.visits).toBe(1);
  });
  it('records the visit past the daily cap, adding 0 Bond', () => {
    const e = entry({ place: 'meadow', bond: { value: 10, day: dayIndex(T0), gained: TUNING.bondPerDay } });
    const r = meadowVisit(coopWith(e), ID, 'ball', testEnv(T0, 1));
    if (!r.ok) throw new Error(r.error);
    expect(pet(r.coop).life.bond).toMatchObject({ value: 10, visits: 4 });
  });
  it('errors for no pet and for a pet that is not in the Meadow', () => {
    const env = testEnv(T0, 1);
    expect(meadowVisit(meadow(), 'nope', 'pat', env)).toEqual({ ok: false, error: 'no-pet' });
    expect(meadowVisit(coopWith(entry()), ID, 'pat', env)).toEqual({ ok: false, error: 'not-in-meadow' });
  });
  it('reports a step up only when one is crossed', () => {
    const e = entry({ place: 'meadow', bond: { value: 24, day: dayIndex(T0), gained: 0 } });
    const r = meadowVisit(coopWith(e), ID, 'pat', testEnv(T0, 1));
    if (!r.ok) throw new Error(r.error);
    expect(r.bondStepUp).toBe('close');
    const plain = meadowVisit(meadow(), ID, 'pat', testEnv(T0, 1));
    expect(plain).not.toHaveProperty('bondStepUp');
  });
});

/** `coop` with today's goals set by hand, and the progress of one goal. */
const goalsAt = (coop: CoopState, now: number, ids: number[]): CoopState => ({ ...coop, goals: { day: Math.floor(now / 86_400_000), items: ids.map((id) => ({ id, n: 0 })) } });
const goalN = (coop: CoopState, id: number): number | undefined => coop.goals?.items.find((i) => i.id === id)?.n;

describe('daily goal hooks', () => {
  it('tuckIn counts a tuck, a failed tuck does not', () => {
    const c = goalsAt(coopWith(entry({ sleeping: true })), T0, [13, 1, 6]);
    const r = tuckIn(c, ID, testEnv(T0, 1));
    if (!r.ok) throw new Error(r.error);
    expect(goalN(r.coop, 13)).toBe(1);
    const awake = goalsAt(coopWith(entry()), T0, [13, 1, 6]);
    expect(tuckIn(awake, ID, testEnv(T0, 1)).ok).toBe(false);
  });
});

describe("collectGift", () => {
  const best = (over: Parameters<typeof entry>[0] = {}) => entry({ bond: { value: 80, day: 1, gained: 0 }, ...over });
  const total = (c: CoopState) => Object.values(c.inventory).reduce((a, b) => a + b, 0);
  it("gives one special food once a day, then again the next day", () => {
    const c0 = coopWith(best());
    const before = total(c0);
    expect(giftReady(pet(c0), T0)).toBe(true);
    const r = collectGift(c0, ID, testEnv(T0, 1));
    if (!r.ok) throw new Error(r.error);
    expect(FOODS.find((f) => f.id === r.foodId)!.basic).toBe(false);
    expect(total(r.coop)).toBe(before + 1);
    expect(r.coop.inventory[r.foodId]).toBe((c0.inventory[r.foodId] ?? 0) + 1);
    expect(pet(r.coop).life.bond?.giftDay).toBe(dayIndex(T0));
    expect(pet(r.coop).life.lastCareAt).toBe(pet(c0).life.lastCareAt);
    expect(giftReady(pet(r.coop), T0)).toBe(false);
    expect(collectGift(r.coop, ID, testEnv(T0 + 1000, 1))).toEqual({ ok: false, error: "collected" });
    const next = collectGift(r.coop, ID, testEnv(T0 + DAY, 1));
    expect(next.ok).toBe(true);
  });
  it("a giftDay in the future is treated as today: not ready today, ready tomorrow", () => {
    const e = best({ bond: { value: 80, day: 1, gained: 0, giftDay: dayIndex(T0) + 5 } });
    const c = coopWith(e);
    expect(giftReady(pet(c), T0)).toBe(false);
    // The next care re-dates it to today, so tomorrow the gift is ready.
    const cared = addBond(pet(c), 1, T0).entry;
    expect(cared.life.bond?.giftDay).toBe(dayIndex(T0));
    expect(giftReady(cared, T0)).toBe(false);
    expect(giftReady(cared, T0 + DAY)).toBe(true);
  });
  it("a clock moved back counts as collected", () => {
    const r = collectGift(coopWith(best()), ID, testEnv(T0, 1));
    if (!r.ok) throw new Error(r.error);
    expect(collectGift(r.coop, ID, testEnv(T0 - 3 * DAY, 1))).toEqual({ ok: false, error: "collected" });
  });
  it("refuses below Bond 80", () => {
    const e = entry({ bond: { value: 79, day: 1, gained: 0 } });
    expect(collectGift(coopWith(e), ID, testEnv(T0, 1))).toEqual({ ok: false, error: "not-best" });
  });
  it("refuses a pet in the Meadow, away, or unknown", () => {
    expect(collectGift(coopWith(best({ place: "meadow" })), ID, testEnv(T0, 1))).toEqual({ ok: false, error: "in-meadow" });
    const away = best();
    const c = coopWith({ ...away, life: { ...away.life, away: { placeId: 0, startedAt: T0, endsAt: T0 + 1000 } as never } });
    const r = collectGift(c, ID, testEnv(T0, 1));
    expect(r.ok).toBe(false);
    expect(collectGift(coopWith(best()), "nope", testEnv(T0, 1))).toEqual({ ok: false, error: "no-pet" });
  });
  it("a sleeping pet can give its gift and stays asleep", () => {
    const r = collectGift(coopWith(best({ sleeping: true })), ID, testEnv(T0, 1));
    if (!r.ok) throw new Error(r.error);
    expect(pet(r.coop).life.sleeping).toBe(true);
  });
});
