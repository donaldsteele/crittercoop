import { TUNING } from '../data';
import { addBond } from './bond';
import { carable, withEntry } from './coop';
import { dayIndex } from './day';
import { noteGoal } from './goals';
import type { Env } from './env';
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
  return tucked.ok ? { ...tucked, coop: noteGoal(tucked.coop, ['tuck'], now) } : tucked;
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
  return visited.ok && event ? { ...visited, coop: noteGoal(visited.coop, [event], now) } : visited;
}
