import { describe, expect, it } from 'vitest';
import type { PetEntry } from './types';
import { addBond, BOND_UNLOCKS, bondRollBonus, bondStep, bondTrainBonus, bondValue, runawayGraceMs, tricksKnown } from './bond';
import { fillStory, BOND_LINES } from '../data';

const DAY = 86_400_000;
const base = { pet: { id: 'a' }, life: { needs: {} } } as unknown as PetEntry;
const withBond = (bond: NonNullable<PetEntry['life']['bond']>): PetEntry => ({ ...base, life: { ...base.life, bond } });

describe('bond', () => {
  it('bondValue is 0 when absent', () => {
    expect(bondValue(base)).toBe(0);
    expect(bondValue(withBond({ value: 40, day: 1, gained: 0 }))).toBe(40);
  });

  it('addBond across a step adds {k 7, a step}; within a step adds nothing', () => {
    const up = addBond(withBond({ value: 24, day: 5, gained: 0 }), 3, 5 * DAY + 7);
    expect(up.stepUp).toBe('close');
    expect(up.entry.life.diary).toEqual([{ at: 5 * DAY + 7, k: 7, a: 2 }]);
    const best = addBond(withBond({ value: 79, day: 5, gained: 0 }), 3, 5 * DAY);
    expect(best.entry.life.diary).toEqual([{ at: 5 * DAY, k: 7, a: 4 }]);
    const within = addBond(withBond({ value: 30, day: 5, gained: 0 }), 3, 5 * DAY);
    expect(within.stepUp).toBeUndefined();
    expect(within.entry.life.diary).toBeUndefined();
    expect(addBond(base, 3, 7 * DAY).entry.life.diary).toBeUndefined();
  });

  it('daily cap: gained 9 and +3 adds 1', () => {
    const r = addBond(withBond({ value: 10, day: 5, gained: 9 }), 3, 5 * DAY + 100);
    expect(r.added).toBe(1);
    expect(r.entry.life.bond).toMatchObject({ value: 11, gained: 10 });
  });

  it('gained resets on a new day', () => {
    const r = addBond(withBond({ value: 10, day: 5, gained: 10 }), 3, 6 * DAY);
    expect(r.added).toBe(3);
    expect(r.entry.life.bond).toMatchObject({ value: 13, day: 6, gained: 3 });
  });

  it('caps at 100', () => {
    const r = addBond(withBond({ value: 99, day: 5, gained: 0 }), 3, 5 * DAY);
    expect(r.entry.life.bond?.value).toBe(100);
    expect(r.added).toBe(1);
  });

  it('is pure and starts from absent', () => {
    const e = withBond({ value: 10, day: 5, gained: 0 });
    const copy = JSON.parse(JSON.stringify(e));
    addBond(e, 3, 5 * DAY);
    expect(e).toEqual(copy);
    expect(addBond(base, 3, 7 * DAY).entry.life.bond).toEqual({ value: 3, day: 7, gained: 3 });
  });

  it('keeps tucked and visits', () => {
    const r = addBond(withBond({ value: 10, day: 5, gained: 0, tucked: true, visits: 2 }), 3, 5 * DAY);
    expect(r.entry.life.bond).toMatchObject({ tucked: true, visits: 2 });
  });

  it('stepUp only when the step rises', () => {
    expect(addBond(withBond({ value: 24, day: 5, gained: 0 }), 3, 5 * DAY).stepUp).toBe('close');
    expect(addBond(withBond({ value: 26, day: 5, gained: 0 }), 3, 5 * DAY).stepUp).toBeUndefined();
    expect(addBond(withBond({ value: 79, day: 5, gained: 0 }), 3, 5 * DAY).stepUp).toBe('best');
  });

  it('bondStep thresholds', () => {
    expect([0, 24, 25, 49, 50, 79, 80, 100].map(bondStep)).toEqual(
      ['friendly', 'friendly', 'close', 'close', 'trusted', 'trusted', 'best', 'best']);
  });

  it('bondRollBonus', () => {
    expect([0, 19, 20, 100].map(bondRollBonus)).toEqual([0, 0, 1, 5]);
  });

  it('runawayGraceMs', () => {
    expect(runawayGraceMs(50)).toBe(86_400_000);
    expect(runawayGraceMs(0)).toBe(0);
  });

  it('BOND_LINES are filled by fillStory', () => {
    expect(BOND_LINES.length).toBeGreaterThanOrEqual(8);
    for (const l of BOND_LINES) expect(fillStory(l.text, { name: 'Pip', place: 'Pond' })).not.toMatch(/\{/);
  });
});

describe("bond unlocks", () => {
  it("tricksKnown by Bond", () => {
    expect(tricksKnown(0)).toEqual([]);
    expect(tricksKnown(24)).toEqual([]);
    expect(tricksKnown(25)).toEqual(["spin"]);
    expect(tricksKnown(50)).toEqual(["spin", "hop"]);
    expect(tricksKnown(80)).toEqual(["spin", "hop", "dance"]);
  });
  it("bondTrainBonus is 2 from 50", () => {
    expect([49, 50, 100].map(bondTrainBonus)).toEqual([0, 2, 2]);
  });
  it("BOND_UNLOCKS lists the three steps", () => {
    expect(BOND_UNLOCKS.map((u) => u.step)).toEqual(["close", "trusted", "best"]);
  });
  it("addBond keeps giftDay, also across a day change", () => {
    const e = withBond({ value: 10, day: 5, gained: 3, visits: 1, giftDay: 5 });
    expect(addBond(e, 2, 5 * DAY).entry.life.bond?.giftDay).toBe(5);
    const next = addBond(e, 2, 6 * DAY).entry.life.bond;
    expect(next?.giftDay).toBe(5);
    expect(next?.visits).toBeUndefined();
  });
});
