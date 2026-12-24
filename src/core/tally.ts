import type { GoalEvent } from '../data';
import { noteFestival } from './festival';
import { noteGoal } from './goals';
import type { CoopState } from './types';

/** Add one per event to the coop's lifetime `tally`. Returns `coop` itself for an empty list. */
export function addTally(coop: CoopState, events: readonly GoalEvent[]): CoopState {
  if (events.length === 0) return coop;
  const tally = { ...coop.tally };
  for (const e of events) tally[e] = (tally[e] ?? 0) + 1;
  return { ...coop, tally };
}

/**
 * Announce real events: count them toward this week's festival, then in `tally` for titles, then toward today's goals
 * exactly as `noteGoal` does.
 */
export function noteEvents(coop: CoopState, events: readonly GoalEvent[], now: number): CoopState {
  return noteGoal(addTally(noteFestival(coop, events, now), events), events, now);
}
