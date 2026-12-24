import { FOODS, TUNING } from '../data';
import { addBond, bondValue } from './bond';
import { carable, withEntry } from './coop';
import { dayIndex } from './day';
import { noteEvents } from './tally';
import type { Env } from './env';
import { hash32, hexToBytes } from './hash';
import { createRng } from './rng';
import { advance } from './needs';
import type { BondStep, CoopState, OpResult, PetEntry, PetId } from './types';

export type VisitAction = 'pat' | 'brush' | 'ball';
/** Which bit of `bond.visits` each Meadow visit sets, reset every day with `bond.day`. */
export const VISIT_BITS: Record<VisitAction, number> = { pat: 1, brush: 2, ball: 4 };

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

/** Visits made today: the stored bits count only while `bond.day` is today. */
export function visitsToday(entry: PetEntry, now: number): number {
  const b = entry.life.bond;
  return b && b.day === dayIndex(now) ? (b.visits ?? 0) : 0;
}

/** Bond for a real interaction; `bondStepUp` is on the result only when a named step was crossed. */
function result(coop: CoopState, bonded: ReturnType<typeof addBond>): OpResult<{ bondStepUp?: BondStep }> {
  return { ok: true, coop: withEntry(coop, bonded.entry), ...(bonded.stepUp ? { bondStepUp: bonded.stepUp } : {}) };
}

/** Tuck a sleeping pet in: adds bondTuck Bond, and its next wake leaves it well rested. */
export function tuckIn(coop: CoopState, petId: PetId, env: Env): OpResult<{ bondStepUp?: BondStep }> {
  const found = carable(coop, petId);
  if (typeof found === 'string') return fail(found === 'no-pet' ? 'no-pet' : 'not-asleep');
  const now = env.now();
  const e = advance(found, now);
  if (!e.life.sleeping) return fail('not-asleep');
  if (e.life.bond?.tucked) return fail('already-tucked');
  const bonded = addBond(e, TUNING.bondTuck, now);
  const life = { ...bonded.entry.life, bond: { ...bonded.entry.life.bond!, tucked: true } };
  const tucked = result(coop, { ...bonded, entry: { ...bonded.entry, life } });
  return tucked.ok ? { ...tucked, coop: noteEvents(tucked.coop, ['tuck'], now) } : tucked;
}

/**
 * Visit a pet resting in the Meadow: pat, brush or toss a ball, each once a day. Adds bondVisit Bond (0 past the daily
 * cap, the visit still counts). Time stands still there, so needs, age and careScore are untouched.
 */
export function meadowVisit(coop: CoopState, petId: PetId, action: VisitAction, env: Env): OpResult<{ bondStepUp?: BondStep }> {
  const entry = coop.pets[petId];
  if (!entry) return fail('no-pet');
  if (entry.life.place !== 'meadow') return fail('not-in-meadow');
  const now = env.now();
  const seen = visitsToday(entry, now);
  const bit = VISIT_BITS[action];
  if (seen & bit) return fail('visited');
  const bonded = addBond(entry, TUNING.bondVisit, now);
  const life = { ...bonded.entry.life, bond: { ...bonded.entry.life.bond!, visits: seen | bit } };
  const visited = result(coop, { ...bonded, entry: { ...bonded.entry, life } });
  const event = action === 'pat' ? 'pat' : action === 'ball' ? 'ball' : undefined;
  return visited.ok && event ? { ...visited, coop: noteEvents(visited.coop, [event], now) } : visited;
}

/** A Best pet has a gift to give when none was collected today. A giftDay after today (clock moved back) counts as collected. */
export function giftReady(entry: PetEntry, now: number): boolean {
  const g = entry.life.bond?.giftDay;
  return bondValue(entry) >= 80 && (g === undefined || Math.min(g, dayIndex(now)) < dayIndex(now));
}

/** Collect the daily gift of a Best pet: 1 special food, the same for a pet and day. Not care, adds no Bond. */
export function collectGift(coop: CoopState, petId: PetId, env: Env): OpResult<{ foodId: number }> {
  const found = carable(coop, petId);
  if (typeof found === 'string') return fail(found);
  if (bondValue(found) < 80) return fail('not-best');
  const now = env.now();
  if (!giftReady(found, now)) return fail('collected');
  const day = dayIndex(now);
  const foods = FOODS.filter((f) => !f.basic);
  const foodId = createRng(hash32('gift', hexToBytes(found.pet.id), day)).pick(foods).id;
  const bond = { ...found.life.bond!, giftDay: day };
  const given = withEntry(coop, { ...found, life: { ...found.life, bond } });
  return { ok: true, coop: { ...given, inventory: { ...given.inventory, [foodId]: (given.inventory[foodId] ?? 0) + 1 } }, foodId };
}
