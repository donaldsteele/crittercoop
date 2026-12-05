import { describe, expect, it } from 'vitest';
import { TUNING } from '../data';
import { todayRecord, trainCharm, trainLimit, trainingLeft, trainStat } from './training';
import type { Genes, Pet, PetEntry, Stats, TrainRecord } from './types';

const DAY = 86_400_000;
const D10 = 10 * DAY + 5 * 3_600_000; // 05:00 on day 10

function entry(stats: Partial<Stats> = {}, train?: TrainRecord): PetEntry {
  const genes: Genes = {
    speciesId: 1, formId: 0, patternId: 0, size: 'normal', traits: [0, 0], favFood: 3, hatedFood: 1,
    favGame: 0, fear: 0, habit: 0, speech: 1, quirk: 1,
  };
  const pet: Pet = {
    id: 'abcdef012345', name: 'Pip', seed: 1, genes, stats: { brawn: 30, speed: 30, wits: 30, charm: 30, ...stats },
    stage: 'baby', bornAt: 0, coopAgeMs: 0, careScore: 0,
    origin: { coopId: 'c0ffee00', coopName: 'Test', how: 'hatched' }, lineage: [],
  };
  return {
    pet,
    life: {
      needs: { hunger: 50, fun: 50, energy: 50 }, place: 'coop', updatedAt: D10, lastCareAt: D10 - 1, sleeping: false,
      ...(train ? { train } : {}),
    },
  };
}

describe('trainStat', () => {
  it('trainStat adds integer points up to 50 and never lowers', () => {
    const a = trainStat(entry({ wits: 49 }).pet, 'wits', 3);
    expect(a.pet.stats.wits).toBe(TUNING.statTrainCap);
    expect(TUNING.statTrainCap).toBe(50);
    expect(a.gained).toBe(1);
    const b = trainStat(entry({ wits: 80 }).pet, 'wits', 2);
    expect(b.pet.stats.wits).toBe(80);
    expect(b.gained).toBe(0);
    const c = trainStat(entry({ speed: 30 }).pet, 'speed', 0);
    expect(c.pet.stats.speed).toBe(30);
    expect(c.gained).toBe(0);
    const d = trainStat(entry({ brawn: 30 }).pet, 'brawn', 2);
    expect(d.pet.stats).toEqual({ brawn: 32, speed: 30, wits: 30, charm: 30 });
    expect(Number.isInteger(d.pet.stats.brawn)).toBe(true);
  });
});

describe('todayRecord', () => {
  it('todayRecord resets only on a later day', () => {
    const rec: TrainRecord = { day: 10, points: 4, charm: 2, last: 'a00000000001' };
    const { life } = entry({}, rec);
    expect(todayRecord(life, D10 + 60_000)).toEqual(rec);
    expect(todayRecord(life, D10 + DAY)).toEqual({ day: 11, points: 0, charm: 0, last: 'a00000000001' });
  });

  it('a backward clock keeps today\'s use, re-dated to today', () => {
    const rec: TrainRecord = { day: 10, points: 4, charm: 2 };
    expect(todayRecord(entry({}, rec).life, D10 - DAY)).toEqual({ ...rec, day: 9 });
  });

  it('a far-future record keeps today\'s use and refills at the next real midnight', () => {
    const e = entry({}, { day: 310, points: 6, charm: 2, last: 'a00000000001' });
    expect(trainingLeft(e, D10)).toBe(0);
    expect(todayRecord(e.life, D10)).toEqual({ day: 10, points: 6, charm: 2, last: 'a00000000001' });
    // The re-dated record is what any training op stores; the next real day refills it.
    const stored = entry({}, todayRecord(e.life, D10));
    expect(trainingLeft(stored, D10 + DAY)).toBe(TUNING.trainPointsPerDay);
  });

  it('a pet without a record gets a fresh one for today', () => {
    expect(todayRecord(entry().life, D10)).toEqual({ day: 10, points: 0, charm: 0 });
  });
});

describe('trainCharm', () => {
  it('trainCharm gives at most 2 a day', () => {
    let e = entry({ charm: 30 });
    const gains: number[] = [];
    for (let i = 0; i < 3; i++) {
      const r = trainCharm(e, D10 + i * 60_000);
      gains.push(r.gained);
      e = r.entry;
    }
    expect(gains).toEqual([1, 1, 0]);
    expect(e.pet.stats.charm).toBe(32);
    expect(e.life.train).toEqual({ day: 10, points: 0, charm: 2 });
    const next = trainCharm(e, D10 + DAY);
    expect(next.gained).toBe(1);
    expect(next.entry.pet.stats.charm).toBe(33);
    expect(next.entry.life.train).toEqual({ day: 11, points: 0, charm: 1 });
  });

  it('trainCharm on a backward clock keeps today\'s use', () => {
    const e = entry({ charm: 30 }, { day: 10, points: 3, charm: 2 });
    const r = trainCharm(e, D10 - DAY);
    expect(r.gained).toBe(0);
    expect(r.entry.pet).toEqual(e.pet);
    expect(r.entry.life.train).toEqual({ day: 9, points: 3, charm: 2 });
    const one = trainCharm(entry({ charm: 30 }, { day: 10, points: 3, charm: 1 }), D10 - DAY);
    expect(one.gained).toBe(1);
    expect(one.entry.life.train).toEqual({ day: 9, points: 3, charm: 2 });
  });

  it('trainCharm stops at the cap, and never touches lastCareAt', () => {
    const e = entry({ charm: TUNING.statTrainCap });
    const r = trainCharm(e, D10);
    expect(r.gained).toBe(0);
    expect(r.entry).toEqual(e);
    const ok = trainCharm(entry({ charm: 10 }), D10);
    expect(ok.entry.life.lastCareAt).toBe(D10 - 1);
  });

  it('a capped trainCharm on a new day only rolls the record over', () => {
    const e = entry({ charm: 80 }, { day: 9, points: 6, charm: 2, last: 'a00000000001' });
    const r = trainCharm(e, D10);
    expect(r.gained).toBe(0);
    expect(r.entry.pet).toEqual(e.pet);
    expect(r.entry.life.train).toEqual({ day: 10, points: 0, charm: 0, last: 'a00000000001' });
  });
});

describe('trainingLeft', () => {
  it('trainingLeft is 6 for a pet without a record', () => {
    expect(trainingLeft(entry(), D10)).toBe(TUNING.trainPointsPerDay);
    expect(TUNING.trainPointsPerDay).toBe(6);
  });

  it('trainingLeft counts today\'s points and resets the next day', () => {
    const e = entry({}, { day: 10, points: 4, charm: 0 });
    expect(trainingLeft(e, D10)).toBe(2);
    expect(trainingLeft(entry({}, { day: 10, points: 9, charm: 0 }), D10)).toBe(0);
    expect(trainingLeft(e, D10 + DAY)).toBe(6);
  });
});

describe("trainLimit with Bond", () => {
  const bonded = (value: number, wearing?: number): PetEntry => {
    const e = entry();
    return { ...e, life: { ...e.life, bond: { value, day: 10, gained: 0 }, ...(wearing !== undefined ? { wearing } : {}) } };
  };
  it("is 6 at Bond 49, 8 at 50, 10 with Kite String at 50", () => {
    expect(trainLimit(bonded(49))).toBe(6);
    expect(trainLimit(bonded(50))).toBe(8);
    expect(trainLimit(bonded(50, 12))).toBe(10);
  });
});
