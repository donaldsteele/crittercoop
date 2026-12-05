import { TUNING } from '../data';
import type { StatKey } from '../data/stories';
import { bondTrainBonus, bondValue } from './bond';
import { dayIndex } from './day';
import { perkOf } from './trinketPerks';
import type { Pet, PetEntry, PetLife, TrainRecord } from './types';

/**
 * Today's training record. A fresh one (keeping `last`) only when today is after the stored day. A record dated in
 * the future (the clock moved backwards) keeps the day's use but is re-dated to today, so it refills at the next
 * real midnight rather than locking training out until that future day.
 */
export function todayRecord(life: PetLife, now: number): TrainRecord {
  const today = dayIndex(now);
  const rec = life.train;
  if (rec && today === rec.day) return rec;
  if (rec && today < rec.day) return { ...rec, day: today };
  return { day: today, points: 0, charm: 0, ...(rec?.last !== undefined ? { last: rec.last } : {}) };
}

/** Add whole points to one stat, up to statTrainCap. A stat already above the cap is kept, never lowered. */
export function trainStat(pet: Pet, stat: StatKey, points: number): { pet: Pet; gained: number } {
  const have = pet.stats[stat];
  const add = Math.max(0, Math.floor(points));
  const next = Math.max(have, Math.min(TUNING.statTrainCap, have + add));
  const gained = next - have;
  if (gained === 0) return { pet, gained: 0 };
  return { pet: { ...pet, stats: { ...pet.stats, [stat]: next } }, gained };
}

/** +1 Charm within charmPerDay and the cap. Not care: lastCareAt is never touched. */
export function trainCharm(entry: PetEntry, now: number): { entry: PetEntry; gained: 0 | 1 } {
  const rec = todayRecord(entry.life, now);
  if (rec.charm < TUNING.charmPerDay) {
    const t = trainStat(entry.pet, 'charm', 1);
    if (t.gained > 0) {
      return { entry: { pet: t.pet, life: { ...entry.life, train: { ...rec, charm: rec.charm + 1 } } }, gained: 1 };
    }
  }
  // Nothing gained: write the record only if an existing one rolled over to a new day.
  if (entry.life.train === undefined || rec === entry.life.train) return { entry, gained: 0 };
  return { entry: { ...entry, life: { ...entry.life, train: rec } }, gained: 0 };
}

/** Training points a pet can gain in a day: the base, plus what its trinket adds. */
export function trainLimit(entry: PetEntry): number {
  return TUNING.trainPointsPerDay + (perkOf(entry.life).trainPerDay ?? 0) + bondTrainBonus(bondValue(entry));
}

/** Training points the pet can still gain today. */
export function trainingLeft(entry: PetEntry, now: number): number {
  return Math.max(0, trainLimit(entry) - todayRecord(entry.life, now).points);
}
