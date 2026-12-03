import { describe, expect, it } from 'vitest';
import { isEggReady, moodOf, advance } from './needs';
import { TUNING } from '../data';
import type { Egg, Expedition, Genes, Needs, Pet, PetEntry } from './types';

const H = 3_600_000;
const T0 = 1_000_000_000_000;

const trip = (startedAt: number, endsAt: number): Expedition => ({
  id: 'abcdef012345', kind: 'explore', placeId: 1, startedAt, endsAt, seed: 1, steps: [], loot: { foods: {} }, fearHit: false,
});

const genes = (traits: [number, number] = [0, 0]): Genes => ({
  speciesId: 1, formId: 0, patternId: 0, size: 'normal', traits, favFood: 0, hatedFood: 1,
  favGame: 0, fear: 0, habit: 0, speech: 0, quirk: 0,
});

function entry(over: {
  needs?: Partial<Needs>; place?: 'coop' | 'meadow'; sleeping?: boolean;
  traits?: [number, number]; careScore?: number;
} = {}): PetEntry {
  const pet: Pet = {
    id: 'abcdef0123456789', name: 'Pip', seed: 1, genes: genes(over.traits), stats: { brawn: 1, speed: 1, wits: 1, charm: 1 },
    stage: 'baby', bornAt: T0, coopAgeMs: 0, careScore: over.careScore ?? 0,
    origin: { coopId: 'c0ffee00', coopName: 'Test', how: 'hatched' }, lineage: [],
  };
  return {
    pet,
    life: {
      needs: { hunger: 100, fun: 100, energy: 100, ...over.needs },
      place: over.place ?? 'coop', updatedAt: T0, lastCareAt: T0, sleeping: over.sleeping ?? false,
    },
  };
}

describe('advance', () => {
  it('hunger drops 6 per hour', () => {
    const out = advance(entry(), T0 + 2 * H);
    expect(out.life.needs.hunger).toBeCloseTo(88);
    expect(out.life.updatedAt).toBe(T0 + 2 * H);
  });

  it('greedy gets hungry faster', () => {
    const out = advance(entry({ traits: [1, 0] }), T0 + 2 * H);
    expect(out.life.needs.hunger).toBeCloseTo(84.4);
  });

  it('needs floor at 0 after 3 days', () => {
    const out = advance(entry(), T0 + 72 * H);
    expect(out.life.needs).toEqual({ hunger: 0, fun: 0, energy: 0 });
  });

  it('does not mutate its input', () => {
    const e = entry();
    const snapshot = structuredClone(e);
    advance(e, T0 + 5 * H);
    expect(e).toEqual(snapshot);
  });

  it('meadow freezes needs and age', () => {
    const e = entry({ place: 'meadow' });
    const out = advance(e, T0 + 120 * H);
    expect(out.life.needs).toEqual(e.life.needs);
    expect(out.pet.coopAgeMs).toBe(0);
    expect(out.life.updatedAt).toBe(T0 + 120 * H);
  });

  it('backward clock changes nothing', () => {
    const e = entry();
    expect(advance(e, T0 - H)).toEqual(e);
    expect(advance(e, T0)).toEqual(e);
    expect(advance(e, T0 - H).life.updatedAt).toBe(T0);
  });

  it('sleep restores energy and wakes at full', () => {
    const out = advance(entry({ sleeping: true, needs: { energy: 40 } }), T0 + 4 * H);
    expect(out.life.sleeping).toBe(false);
    expect(out.life.needs.energy).toBeCloseTo(96);
  });

  it('sleeping slows hunger and leaves fun alone', () => {
    const out = advance(entry({ sleeping: true, needs: { energy: 0 } }), T0 + 2 * H);
    expect(out.life.sleeping).toBe(true);
    expect(out.life.needs.energy).toBeCloseTo(40);
    expect(out.life.needs.hunger).toBeCloseTo(94);
    expect(out.life.needs.fun).toBe(100);
  });

  it('coopAgeMs accrues only in the coop', () => {
    expect(advance(entry(), T0 + 3 * H).pet.coopAgeMs).toBe(3 * H);
    expect(advance(entry({ place: 'meadow' }), T0 + 3 * H).pet.coopAgeMs).toBe(0);
  });

  it('neglect lowers careScore', () => {
    const out = advance(entry({ needs: { hunger: 6 } }), T0 + 10 * H);
    expect(out.pet.careScore).toBe(-9);
  });

  it('careScore clamps to i16', () => {
    const out = advance(entry({ needs: { hunger: 0 }, careScore: -32760 }), T0 + 20 * H);
    expect(out.pet.careScore).toBe(-32768);
  });

  it('advance never sets ranAwayAt', () => {
    expect(TUNING.runawayEnabled).toBe(true);
    expect(advance(entry(), T0 + 120 * H).life.ranAwayAt).toBeUndefined();
  });

  it('a ran-away pet is frozen', () => {
    const e = entry({ needs: { hunger: 40, fun: 30, energy: 20 }, careScore: 5 });
    const ran: PetEntry = { ...e, life: { ...e.life, ranAwayAt: T0 } };
    const out = advance(ran, T0 + 120 * H);
    expect(out.life.needs).toEqual(ran.life.needs);
    expect(out.pet.coopAgeMs).toBe(0);
    expect(out.pet.careScore).toBe(5);
    expect(out.life.ranAwayAt).toBe(T0);
    expect(out.life.updatedAt).toBe(T0 + 120 * H);
  });

  it('an away pet drains at the away rate until endsAt, then at the normal rate', () => {
    const e = entry({ sleeping: true });
    const away: PetEntry = { ...e, life: { ...e.life, away: trip(T0, T0 + 2 * H) } };
    const mid = advance(away, T0 + 2 * H);
    expect(mid.life.needs.hunger).toBeCloseTo(100 - 6 * TUNING.awayNeedsFactor * 2);
    expect(mid.life.needs.fun).toBeCloseTo(100 - 5 * TUNING.awayNeedsFactor * 2); // awake: fun drains too
    expect(mid.life.sleeping).toBe(false);
    const past = advance(away, T0 + 3 * H);
    expect(past.life.needs.hunger).toBeCloseTo(100 - 6 * TUNING.awayNeedsFactor * 2 - 6);
    // Advancing in steps across endsAt gives the same result.
    expect(advance(advance(away, T0 + H), T0 + 3 * H).life.needs.hunger).toBeCloseTo(past.life.needs.hunger);
    expect(advance(mid, T0 + 3 * H).life.needs.hunger).toBeCloseTo(past.life.needs.hunger);
  });
});

describe('moodOf', () => {
  const avg = (a: number): Needs => ({ hunger: a, fun: a, energy: a });
  it('thresholds', () => {
    expect(moodOf(avg(70))).toBe('happy');
    expect(moodOf(avg(69.9))).toBe('ok');
    expect(moodOf(avg(40))).toBe('ok');
    expect(moodOf(avg(15))).toBe('sad');
    expect(moodOf(avg(14.9))).toBe('miserable');
  });
});

describe('isEggReady', () => {
  const egg = (over: Partial<Egg>): Egg => ({
    id: 'e1', speciesId: 1, parents: [], hatchSeed: 1,
    origin: { coopId: 'c0ffee00', coopName: 'Test', how: 'egg' }, incubating: false, arrivedAt: T0, ...over,
  });
  it('is ready only when incubating and hatchAt has passed', () => {
    expect(isEggReady(egg({}), T0 + H)).toBe(false);
    expect(isEggReady(egg({ incubating: true, hatchAt: T0 + 10 }), T0 + 9)).toBe(false);
    expect(isEggReady(egg({ incubating: true, hatchAt: T0 + 10 }), T0 + 10)).toBe(true);
  });
});

describe('neglect for drift', () => {
  const adult = (e: PetEntry, neglectMs = 0): PetEntry => ({
    pet: { ...e.pet, stage: 'adult' },
    life: { ...e.life, drift: { windowStart: 0, neglectMs, pampers: 0, neglectDays: 0, pamperDays: 0 } },
  });

  it('an adult with a record collects neglect ms exactly', () => {
    // Hunger 60 at 6/h reaches 0 after 10 h; Fun and Energy stay above 0 for 15 h.
    const start = adult(entry({ needs: { hunger: 60 } }));
    const once = advance(start, T0 + 15 * H);
    expect(Math.abs(once.life.drift!.neglectMs - 5 * H)).toBeLessThanOrEqual(1);
    let split = start;
    for (let i = 1; i <= 3600; i++) split = advance(split, T0 + i * 15_000);
    expect(split.life.updatedAt).toBe(T0 + 15 * H);
    expect(Math.abs(split.life.drift!.neglectMs - 5 * H)).toBeLessThanOrEqual(1);
    // careScore behaves exactly as it does without a record.
    const plain = advance(entry({ needs: { hunger: 60 } }), T0 + 15 * H);
    expect(once.pet.careScore).toBe(plain.pet.careScore);
    expect(once.pet.careScore).toBe(-5);
  });

  it('a pet without a record collects nothing', () => {
    const out = advance(entry({ needs: { hunger: 0 } }), T0 + 5 * H);
    expect(out.life.drift).toBeUndefined();
  });

  it('while asleep only hunger counts as neglect', () => {
    // Fun at 0 while asleep is not neglect; Energy refills in 5 h (0 to 100 at 20/h), then the pet wakes with Fun at 0.
    const asleep = adult(entry({ needs: { hunger: 100, fun: 0, energy: 0 }, sleeping: true }));
    const out = advance(asleep, T0 + 4 * H);
    expect(out.life.sleeping).toBe(true);
    expect(out.life.drift!.neglectMs).toBe(0);
    const woke = advance(asleep, T0 + 7 * H);
    expect(woke.life.sleeping).toBe(false);
    expect(Math.abs(woke.life.drift!.neglectMs - 2 * H)).toBeLessThanOrEqual(1);
    // Hunger 3 at 3/h asleep reaches 0 after 1 h: the next 2 h asleep are neglect.
    const hungry = advance(adult(entry({ needs: { hunger: 3, fun: 100, energy: 0 }, sleeping: true })), T0 + 3 * H);
    expect(Math.abs(hungry.life.drift!.neglectMs - 2 * H)).toBeLessThanOrEqual(1);
  });

  it('awkward fractional rates leave neglect below 1 ms when no need reached 0', () => {
    // Greedy + lazy: hunger 7.8/h, fun 6/h, energy 2.8/h. Hunger 39 reaches exactly 0 at 5 h.
    let e = adult(entry({ needs: { hunger: 39 }, traits: [1, 2] }));
    const steps = [0.7, 1.3, 0.11, 0.89, 1.0 / 3, 1.0 / 7, 0.517];
    let at = T0;
    for (const s of steps) {
      at += s * H;
      e = advance(e, at);
    }
    at = T0 + 5 * H;
    e = advance(e, at);
    expect(e.life.drift!.neglectMs).toBeLessThan(1);
  });
});
