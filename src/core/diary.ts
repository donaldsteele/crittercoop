import { TUNING } from '../data';
import { ARRIVED_COPY, ARRIVED_EGG, ARRIVED_HATCHED, DIARY_KEEP, DIARY_MERGES, DIARY_MERGE_ANY_A, DK } from '../data/diaryKinds';
import { dayIndex } from './day';
import type { DiaryEntry, Origin, PetEntry, PetLife } from './types';

export const DIARY_MAX = 60;
const MAX_FIELD = 2 ** 31;

/** Build an entry without writing absent fields as undefined. */
function make(at: number, k: number, a?: number, b?: number, n?: number): DiaryEntry {
  const e: DiaryEntry = { at, k };
  if (a !== undefined) e.a = a;
  if (b !== undefined) e.b = b;
  if (n !== undefined) e.n = n;
  return e;
}

/** Drop the oldest droppable entries until at most DIARY_MAX remain; kinds in DIARY_KEEP are never dropped. */
function capped(next: DiaryEntry[]): DiaryEntry[] {
  while (next.length > DIARY_MAX) {
    const drop = next.findIndex((x) => !DIARY_KEEP.includes(x.k));
    if (drop < 0) break;
    next.splice(drop, 1);
  }
  return next;
}

/** Add an entry: merge it into the newest entry of the same kind and place on the same UTC day for merging kinds, else append, then apply the cap. */
export function addDiary(life: PetLife, e: DiaryEntry): PetLife {
  const list = life.diary ?? [];
  if (DIARY_MERGES.includes(e.k)) {
    const day = dayIndex(e.at);
    const anyA = DIARY_MERGE_ANY_A.includes(e.k);
    let i = list.length - 1;
    while (i >= 0 && !(list[i]!.k === e.k && (anyA || list[i]!.a === e.a) && dayIndex(list[i]!.at) === day)) i--;
    const found = list[i];
    if (found) {
      const b = (found.b ?? 0) | (e.b ?? 0);
      const merged = make(found.at, found.k, found.a, b || undefined, (found.n ?? 1) + 1);
      return { ...life, diary: list.map((x, j) => (j === i ? merged : x)) };
    }
  }
  return { ...life, diary: capped([...list, make(e.at, e.k, e.a, e.b, e.n)]) };
}

export function withDiary(entry: PetEntry, e: DiaryEntry): PetEntry {
  return { ...entry, life: addDiary(entry.life, e) };
}

export function arrivedHow(how: Origin['how']): number {
  return how === 'hatched' ? ARRIVED_HATCHED : how === 'copy' ? ARRIVED_COPY : ARRIVED_EGG;
}

/**
 * Give a pet its first entries, once: it runs when the pet has no diary or no arrived entry (a moment may have been
 * recorded first). Existing entries are kept; the result is ordered by `at`. A diary with an arrived entry is unchanged.
 */
export function backfillDiary(entry: PetEntry, coopCreatedAt: number, now: number): PetEntry {
  const have = entry.life.diary ?? [];
  if (have.some((d) => d.k === DK.arrived)) return entry;
  const { pet, life } = entry;
  const born = Math.max(pet.bornAt, coopCreatedAt);
  const has = (k: number): boolean => have.some((d) => d.k === k);
  const added: DiaryEntry[] = [make(born, DK.arrived, arrivedHow(pet.origin.how))];
  // Only a rough date: growing up runs on coop time, not the clock.
  if (pet.stage === 'adult' && !has(DK.grew)) added.push(make(Math.min(now, born + TUNING.babyToAdultMs), DK.grew));
  if (life.gameNight && !has(DK.gameNight)) added.push(make(now, DK.gameNight, life.gameNight.best));
  if (!has(DK.started)) added.push(make(now, DK.started));
  // Array.prototype.sort is stable, so equal times keep their order (existing entries first).
  const diary = capped([...have, ...added].sort((x, y) => x.at - y.at));
  return { pet, life: { ...life, diary } };
}

const isInt = (v: unknown, min: number, max: number): boolean =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

export function isDiary(v: unknown): v is DiaryEntry[] {
  return Array.isArray(v) && v.length <= DIARY_MAX && v.every((x) =>
    typeof x === 'object' && x !== null && !Array.isArray(x) &&
    typeof x.at === 'number' && Number.isFinite(x.at) && x.at >= 0 && isInt(x.k, 1, 255) &&
    (x.a === undefined || isInt(x.a, 0, MAX_FIELD)) && (x.b === undefined || isInt(x.b, 0, MAX_FIELD)) &&
    (x.n === undefined || isInt(x.n, 2, Infinity)));
}
