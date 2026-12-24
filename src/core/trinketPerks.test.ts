import { describe, expect, it } from 'vitest';
import { TRINKETS, TRINKET_PERKS, TUNING } from '../data';
import { dayIndex } from './day';
import { addBond } from './bond';
import { advance } from './needs';
import { trainingLeft, trainLimit } from './training';
import { perkOf } from './trinketPerks';
import { entry, T0 } from './trinketFixtures';

const H = 3_600_000;

const ACORN = 1, GLOW = 5, KITE = 12, PEARL = 15;

describe('TRINKET_PERKS', () => {
  it('has exactly one row for each of TRINKETS, in the same order', () => {
    expect(TRINKET_PERKS.map((p) => p.trinketId)).toEqual(TRINKETS.map((t) => t.id));
  });
  it('carries the 16 perk texts', () => {
    expect(TRINKET_PERKS.slice(0, 16).map((p) => p.text)).toEqual([
      'Gets hungry slower', 'Lucky on trips', 'Tires slower', 'Sharper on trips', 'Sleeps better', 'Stronger on trips',
      'Loves games', 'Spots trinkets', 'Light on its feet', 'Faster on trips', 'Stays cheerful', 'Trains more',
      'Charming on trips', 'Brings more food', 'Bonds faster', 'Spots eggs',
    ]);
  });
});

describe('perkOf', () => {
  it('is the worn trinket effect, and {} for nothing or an unknown id', () => {
    expect(perkOf(entry({ wearing: ACORN }).life)).toEqual({ needsMul: { hunger: 0.8 } });
    expect(perkOf(entry().life)).toEqual({});
    expect(perkOf(entry({ wearing: 200 }).life)).toEqual({});
  });
});

describe('needs', () => {
  it('hunger with Acorn Cap falls 0.8x as far over 10 hours', () => {
    const plain = advance(entry(), T0 + 10 * H).life.needs.hunger;
    const worn = advance(entry({ wearing: ACORN }), T0 + 10 * H).life.needs.hunger;
    expect(100 - worn).toBeCloseTo((100 - plain) * 0.8, 6);
    expect(plain).toBeLessThan(100);
  });
  it('a sleeping pet with Glow Shard reaches 100 Energy in 0.8x the time', () => {
    const start = { needs: { energy: 20 }, sleeping: true };
    const toFull = (80 / TUNING.sleepEnergyPerHour) * H;
    expect(advance(entry(start), T0 + toFull * 0.99).life.sleeping).toBe(true);
    expect(advance(entry({ ...start, wearing: GLOW }), T0 + toFull * 0.81).life.sleeping).toBe(false);
    expect(advance(entry({ ...start, wearing: GLOW }), T0 + toFull * 0.79).life.sleeping).toBe(true);
  });
  it('without a trinket the numbers are the old ones', () => {
    const a = advance(entry(), T0 + 6 * H);
    expect(a.life.needs.hunger).toBeCloseTo(100 - TUNING.hungerPerHour * 6, 6);
  });
});

describe('training', () => {
  it('trainLimit adds trainPerDay: Kite String gives 8 on a fresh day', () => {
    expect(trainLimit(entry())).toBe(TUNING.trainPointsPerDay);
    expect(trainLimit(entry({ wearing: KITE }))).toBe(TUNING.trainPointsPerDay + 2);
    expect(trainingLeft(entry({ wearing: KITE }), T0)).toBe(8);
    expect(trainingLeft(entry(), T0)).toBe(6);
  });
});

describe('bond', () => {
  it('Pearl lets Bond gain 13 in a day, and no trinket stops at 10', () => {
    const day = dayIndex(T0);
    const full = { value: 0, day, gained: 0 };
    const withPearl = addBond({ ...entry({ wearing: PEARL }), life: { ...entry({ wearing: PEARL }).life, bond: full } }, 50, T0);
    expect(withPearl.added).toBe(TUNING.bondPerDay + 3);
    expect(addBond(entry(), 50, T0).added).toBe(TUNING.bondPerDay);
  });
  it('13 gained with Pearl, then Pearl off: the next gain is 0, nothing goes negative', () => {
    const day = dayIndex(T0);
    const e = entry();
    const r = addBond({ ...e, life: { ...e.life, bond: { value: 20, day, gained: 13 } } }, 5, T0);
    expect(r.added).toBe(0);
    expect(r.entry.life.bond).toMatchObject({ value: 20, gained: 13 });
  });
  it('10 gained without Pearl, then Pearl on: 3 more can be gained', () => {
    const day = dayIndex(T0);
    const e = entry({ wearing: PEARL });
    const r = addBond({ ...e, life: { ...e.life, bond: { value: 20, day, gained: 10 } } }, 5, T0);
    expect(r.added).toBe(3);
  });
});
