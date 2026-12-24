// Weekly festivals (v0.16.0). Imported by tally.ts, which coop.ts imports, so this file must not import coop or hatOps.
import { CLASSIC_DISHES, FESTIVAL_CYCLE, FESTIVAL_EPOCH_WEEK, getFestival, getHat } from '../data';
import type { FestivalDef, GoalEvent, HatDef } from '../data';
import { DK } from '../data/diaryKinds';
import { festivalWeek, weekday } from './day';
import { withDiary } from './diary';
import { hash32, hexToBytes } from './hash';
import { createRng } from './rng';
import type { CoopState, PetEntry } from './types';

/** The festival of a local week: FESTIVAL_CYCLE from FESTIVAL_EPOCH_WEEK, cycling the same way before it. */
export function festivalFor(week: number): FestivalDef {
  const n = FESTIVAL_CYCLE.length;
  return getFestival(FESTIVAL_CYCLE[((week - FESTIVAL_EPOCH_WEEK) % n + n) % n]!)!;
}

/** This week's festival and progress. Pure: the steps are [0, 0, 0] unless the stored week is this week. */
export function festivalNow(
  coop: CoopState, now: number, offsetMin?: number,
): { def: FestivalDef; week: number; steps: number[]; done: boolean; daysLeft: number } {
  const week = festivalWeek(now, offsetMin);
  const stored = coop.festival?.week === week ? coop.festival : undefined;
  return {
    def: festivalFor(week), week, steps: stored ? [...stored.steps] : [0, 0, 0], done: stored?.done === true,
    daysLeft: 6 - weekday(now, offsetMin),
  };
}

/** How many of the festival's steps are at their need. */
export function stepsDone(steps: readonly number[], def: FestivalDef): number {
  return def.steps.filter((s, i) => (steps[i] ?? 0) >= s.need).length;
}

/** The cooked treat a finished festival pays when its hat is already owned, the same for a coop and week. */
export function festivalBonus(coopId: string, week: number): { dishId: number } {
  return { dishId: createRng(hash32('festival-bonus', hexToBytes(coopId), week)).pick(CLASSIC_DISHES).id };
}

export const homeInCoop = (e: PetEntry): boolean => e.life.place === 'coop' && e.life.away === undefined && e.life.ranAwayAt === undefined;

/**
 * Count real events toward this week's festival, each step capped at its need. Returns `coop` itself when this week is
 * done or no step moved. The event that brings all three to their need finishes it in the same write: `done`, the hat
 * (or one festivalBonus treat when the hat is owned), `tally.festival` and a diary entry for every pet home in the coop.
 */
export function noteFestival(coop: CoopState, events: readonly GoalEvent[], now: number, offsetMin?: number): CoopState {
  const cur = festivalNow(coop, now, offsetMin);
  if (cur.done) return coop;
  let moved = false;
  const steps = cur.def.steps.map((s, i) => {
    const n = cur.steps[i] ?? 0;
    const hits = events.filter((e) => e === s.event).length;
    const next = Math.min(s.need, n + hits);
    if (next !== n) moved = true;
    return next;
  });
  if (!moved) return coop;
  if (stepsDone(steps, cur.def) < 3) return { ...coop, festival: { week: cur.week, steps } };
  const owned = coop.hats ?? [];
  let paid: Partial<CoopState>;
  if (owned.includes(cur.def.hat)) {
    const { dishId } = festivalBonus(coop.coopId, cur.week);
    paid = { treats: { ...coop.treats, [dishId]: (coop.treats?.[dishId] ?? 0) + 1 } };
  } else {
    paid = { hats: [...new Set([...owned, cur.def.hat])].sort((a, b) => a - b) };
  }
  const pets = Object.fromEntries(Object.entries(coop.pets).map(([id, e]) =>
    [id, homeInCoop(e) ? withDiary(e, { at: now, k: DK.festival, a: cur.def.id }) : e]));
  return {
    ...coop, ...paid, pets,
    tally: { ...coop.tally, festival: (coop.tally?.festival ?? 0) + 1 },
    festival: { week: cur.week, steps, done: true },
  };
}

export interface FestivalDone { def: FestivalDef; hat?: HatDef; dishId?: number }

/** The festival finished in `after` and not already in `before` (same week), with what it paid, for the toast. */
export function festivalDoneSince(before: CoopState, after: CoopState): FestivalDone | undefined {
  const f = after.festival;
  if (!f?.done) return undefined;
  if (before.festival?.week === f.week && before.festival.done) return undefined;
  const def = festivalFor(f.week);
  const hat = getHat(def.hat);
  if (hat && (after.hats ?? []).includes(def.hat) && !(before.hats ?? []).includes(def.hat)) return { def, hat };
  return { def, dishId: festivalBonus(after.coopId, f.week).dishId };
}
