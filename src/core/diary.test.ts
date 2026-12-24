import { describe, expect, it } from 'vitest';
import { TUNING } from '../data';
import { DK, TRIP_EGG, TRIP_TRINKET } from '../data/diaryKinds';
import { DIARY_KEEP, DIARY_MERGES } from '../data/diaryKinds';
import { DIARY_MAX, addDiary, backfillDiary, isDiary } from './diary';
import type { DiaryEntry, PetEntry, PetLife } from './types';

const DAY = 86_400_000;
const D0 = Date.UTC(2026, 11, 2, 10, 0, 0);
const baseLife = { needs: { hunger: 100, fun: 100, energy: 100 }, place: 'coop', updatedAt: 0, lastCareAt: 0, sleeping: false } as PetLife;
const add = (l: PetLife, ...es: DiaryEntry[]) => es.reduce(addDiary, l);

function entry(over: { bornAt?: number; stage?: 'baby' | 'adult'; how?: 'hatched' | 'copy' | 'egg'; gn?: boolean } = {}): PetEntry {
  const life: PetLife = over.gn ? { ...baseLife, gameNight: { played: 1, trophies: 0, best: 2, nights: [1] } } : baseLife;
  return {
    pet: { bornAt: over.bornAt ?? D0, stage: over.stage ?? 'baby', origin: { coopId: 'x', coopName: 'x', how: over.how ?? 'hatched' } } as PetEntry['pet'],
    life,
  };
}

describe('addDiary', () => {
  it('append adds at the end, oldest first', () => {
    const l = add(baseLife, { at: 1, k: DK.arrived, a: 1 }, { at: 2, k: DK.grew });
    expect(l.diary).toEqual([{ at: 1, k: 1, a: 1 }, { at: 2, k: 2 }]);
    expect(baseLife.diary).toBeUndefined();
  });
  it('spar wins on one UTC day merge into one entry with n 3; a loss the same day is its own entry', () => {
    const l = add(baseLife, { at: D0, k: DK.spar, a: 1 }, { at: D0 + 1000, k: DK.spar, a: 1 }, { at: D0 + 2000, k: DK.spar, a: 1 },
      { at: D0 + 3000, k: DK.spar, a: 0 });
    expect(l.diary).toEqual([{ at: D0, k: 9, a: 1, n: 3 }, { at: D0 + 3000, k: 9, a: 0 }]);
  });
  it('trip to the same place the same day merges and ORs b flags (1 then 2 → 3); a different place does not merge', () => {
    const l = add(baseLife, { at: D0, k: DK.trip, a: 2, b: TRIP_TRINKET }, { at: D0 + 5, k: DK.trip, a: 2, b: TRIP_EGG },
      { at: D0 + 9, k: DK.trip, a: 3 });
    expect(l.diary).toEqual([{ at: D0, k: 3, a: 2, b: 3, n: 2 }, { at: D0 + 9, k: 3, a: 3 }]);
    expect(add(baseLife, { at: D0, k: DK.trip, a: 2 }, { at: D0, k: DK.trip, a: 2 }).diary![0]).not.toHaveProperty('b');
  });
  it('alternating spar results on one day merge into two entries, not four', () => {
    const l = add(baseLife, { at: D0, k: DK.spar, a: 1 }, { at: D0 + 1, k: DK.spar, a: 0 }, { at: D0 + 2, k: DK.spar, a: 1 }, { at: D0 + 3, k: DK.spar, a: 0 });
    expect(l.diary).toEqual([{ at: D0, k: 9, a: 1, n: 2 }, { at: D0 + 1, k: 9, a: 0, n: 2 }]);
  });
  it('a trip elsewhere in between does not block merging the same place again that day', () => {
    const l = add(baseLife, { at: D0, k: DK.trip, a: 2 }, { at: D0 + 1, k: DK.trip, a: 3 }, { at: D0 + 2, k: DK.trip, a: 2 });
    expect(l.diary).toEqual([{ at: D0, k: 3, a: 2, n: 2 }, { at: D0 + 1, k: 3, a: 3 }]);
  });
  it('the next UTC day still appends after an alternating day', () => {
    const l = add(baseLife, { at: D0, k: DK.spar, a: 1 }, { at: D0 + 1, k: DK.spar, a: 0 }, { at: D0 + DAY, k: DK.spar, a: 1 });
    expect(l.diary).toHaveLength(3);
  });
  it('kinds that do not merge (grew, medal) always append', () => {
    expect(add(baseLife, { at: D0, k: DK.grew }, { at: D0, k: DK.grew }, { at: D0, k: DK.medal, a: 1 }, { at: D0, k: DK.medal, a: 1 }).diary).toHaveLength(4);
  });
  it('a merge across UTC midnight appends instead', () => {
    const mid = Math.floor(D0 / DAY) * DAY + DAY;
    expect(add(baseLife, { at: mid - 1, k: DK.spar, a: 1 }, { at: mid, k: DK.spar, a: 1 }).diary).toHaveLength(2);
  });
  it('cap keeps protected kinds: arrived + 100 days of spars → length 60, entry[0].k === 1', () => {
    let l = add(baseLife, { at: 0, k: DK.arrived, a: 1 });
    for (let i = 1; i <= 100; i++) l = addDiary(l, { at: i * DAY, k: DK.spar, a: 1 });
    expect(l.diary).toHaveLength(DIARY_MAX);
    expect(l.diary![0]!.k).toBe(1);
    expect(l.diary![59]!.at).toBe(100 * DAY);
  });
});

describe('team trip diary', () => {
  it('kind 15 merges like trips (same UTC day and place) and is droppable by the cap', () => {
    expect(DK.teamTrip).toBe(15);
    expect(DIARY_MERGES).toContain(15);
    expect(DIARY_KEEP).not.toContain(15);
    const l = add(baseLife, { at: D0, k: DK.teamTrip, a: 2, b: TRIP_TRINKET }, { at: D0 + 5, k: DK.teamTrip, a: 2, b: TRIP_EGG },
      { at: D0 + 9, k: DK.teamTrip, a: 3 }, { at: D0 + 12, k: DK.trip, a: 2 });
    expect(l.diary).toEqual([{ at: D0, k: 15, a: 2, b: 3, n: 2 }, { at: D0 + 9, k: 15, a: 3 }, { at: D0 + 12, k: 3, a: 2 }]);
    expect(add(baseLife, { at: D0, k: DK.teamTrip, a: 2 }, { at: D0 + DAY, k: DK.teamTrip, a: 2 }).diary).toHaveLength(2);
    let c = add(baseLife, { at: 0, k: DK.arrived, a: 1 });
    for (let i = 1; i <= 100; i++) c = addDiary(c, { at: i * DAY, k: DK.teamTrip, a: 1 });
    expect(c.diary).toHaveLength(DIARY_MAX);
    expect(c.diary![0]!.k).toBe(1);
    expect(c.diary![1]!.at).toBe(42 * DAY);
  });
});

describe('backfillDiary', () => {
  it('copy pet with bornAt before coop.createdAt is dated coop.createdAt, a 2', () => {
    const e = backfillDiary(entry({ bornAt: 10, how: 'copy' }), 500, 900);
    expect(e.life.diary![0]).toEqual({ at: 500, k: 1, a: 2 });
  });
  it('adult gets k 2 at or before now; baby does not', () => {
    const adult = backfillDiary(entry({ stage: 'adult' }), 0, D0 + 1).life.diary!;
    expect(adult.map((d) => d.k)).toEqual([1, 2, 14]);
    expect(adult[1]!.at).toBe(D0 + 1);
    const later = backfillDiary(entry({ stage: 'adult' }), 0, D0 + 10 * TUNING.babyToAdultMs).life.diary!;
    expect(later[1]!.at).toBe(D0 + TUNING.babyToAdultMs);
    expect(backfillDiary(entry(), 0, D0).life.diary!.map((d) => d.k)).toEqual([1, 14]);
  });
  it('gameNight best 2 gives {k 11, a 2}; ends with k 14 at now', () => {
    const d = backfillDiary(entry({ gn: true }), 0, D0 + 7).life.diary!;
    expect(d.map((x) => x.k)).toEqual([1, 11, 14]);
    expect(d[1]).toEqual({ at: D0 + 7, k: 11, a: 2 });
    expect(d[2]).toEqual({ at: D0 + 7, k: 14 });
  });
  it('runs once: a diary that already has an arrived entry is returned unchanged', () => {
    const e = entry();
    const withArrived = { ...e, life: { ...e.life, diary: [{ at: D0, k: 1, a: 1 }] } };
    expect(backfillDiary(withArrived, 0, D0)).toBe(withArrived);
    const done = backfillDiary(e, 0, D0);
    expect(backfillDiary(done, 0, D0 + 5)).toBe(done);
  });
  it('backfill applies the same cap, never dropping kinds 1, 2 and 14', () => {
    const e = entry({ stage: 'adult' });
    const full = { ...e, life: { ...e.life, diary: Array.from({ length: DIARY_MAX }, (_, i) => ({ at: D0 + i, k: 3, a: i })) } };
    const d = backfillDiary(full, 0, D0 + 1000).life.diary!;
    expect(d).toHaveLength(DIARY_MAX);
    expect(d.filter((x) => [1, 2, 14].includes(x.k)).map((x) => x.k).sort((a, b) => a - b)).toEqual([1, 2, 14]);
  });
  it('a diary with only a moment gets arrived and started added, ordered by at', () => {
    const e = entry();
    const moved = { ...e, life: { ...e.life, diary: [{ at: D0 + 100, k: 13 }] } };
    const d = backfillDiary(moved, 0, D0 + 50).life.diary!;
    expect(d).toEqual([{ at: D0, k: 1, a: 1 }, { at: D0 + 50, k: 14 }, { at: D0 + 100, k: 13 }]);
  });
});

describe('isDiary', () => {
  const ok = { at: 1, k: 3 };
  it('rejects: not array, 61 items, k "x", k 0, n 1, at NaN; accepts unknown k 40', () => {
    expect(isDiary('x')).toBe(false);
    expect(isDiary(Array.from({ length: 61 }, () => ok))).toBe(false);
    expect(isDiary([{ at: 1, k: 'x' }])).toBe(false);
    expect(isDiary([{ at: 1, k: 0 }])).toBe(false);
    expect(isDiary([{ ...ok, n: 1 }])).toBe(false);
    expect(isDiary([{ at: NaN, k: 3 }])).toBe(false);
    expect(isDiary([{ ...ok, a: 2 ** 31 + 1 }])).toBe(false);
    expect(isDiary([null])).toBe(false);
    expect(isDiary([{ at: 1, k: 40 }, { ...ok, a: 0, b: 2 ** 31, n: 2 }, ok])).toBe(true);
    expect(isDiary(Array.from({ length: 60 }, () => ok))).toBe(true);
  });
});

describe('kind 16 (hat) merging', () => {
  it('kind 16 merges across different a on the same UTC day and keeps the first a; kind 3 still merges only on equal a', () => {
    const l = add(baseLife, { at: D0, k: DK.hat, a: 2 }, { at: D0 + 5, k: DK.hat, a: 7 }, { at: D0 + 9, k: DK.hat, a: 3 });
    expect(l.diary).toEqual([{ at: D0, k: 16, a: 2, n: 3 }]);
    expect(add(baseLife, { at: D0, k: DK.hat, a: 2 }, { at: D0 + DAY, k: DK.hat, a: 3 }).diary).toHaveLength(2);
    expect(add(baseLife, { at: D0, k: DK.trip, a: 2 }, { at: D0 + 1, k: DK.trip, a: 3 }).diary).toHaveLength(2);
  });
});
