import { GAME_TUNING, SNACK_FACES, VISITORS_RULES as R } from '../../data';
import { hash32 } from '../hash';
import { createRng } from '../rng';
import { endState, lerp, slices } from './common';

const DURATION = GAME_TUNING.visitors.durationMs;

export interface Visitor {
  index: number;
  /** The snack face (0..5) it wants. */
  wanted: number;
  /** The offered faces: the wanted one and others, distinct, in shuffled order. */
  choices: readonly number[];
  arrivedAt: number;
  /** How long it waits before leaving, ms. */
  patience: number;
}
export interface VisitorEvent { type: 'arrive' | 'timeout'; index: number }
export interface VisitorsState {
  t: number; endAt: number; seed: number;
  /** Who is waiting, or null in the gap between visitors. */
  visitor: Visitor | null;
  /** When the next visitor arrives (while visitor is null). */
  nextAt: number;
  /** Index of the next visitor to arrive. */
  next: number;
  served: number; score: number; done: boolean; gaveUp: boolean;
  /** From the last step only: arrivals and timeouts. */
  events: VisitorEvent[];
}
export type PickEvent = 'yum' | 'oops' | 'ignored';

/** Visitor `index` of a seed: what it wants and its choices, without time. */
export function visitorAt(seed: number, index: number, arrivedAt = 0): Visitor {
  const rng = createRng(hash32('visitor', seed, index));
  const wanted = rng.int(SNACK_FACES.length);
  const others = SNACK_FACES.map((_, i) => i).filter((i) => i !== wanted);
  const choices = [wanted];
  while (choices.length < R.choices) choices.push(others.splice(rng.int(others.length), 1)[0]!);
  for (let i = choices.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [choices[i], choices[j]] = [choices[j]!, choices[i]!];
  }
  const patience = Math.round(lerp(R.patienceStart, R.patienceEnd, Math.min(1, arrivedAt / DURATION)));
  return { index, wanted, choices, arrivedAt, patience };
}

export function newVisitors(seed: number, giveUp: number | null): VisitorsState {
  return {
    t: 0, endAt: Math.min(DURATION, giveUp ?? Infinity), seed, visitor: null, nextAt: R.gapMs, next: 0,
    served: 0, score: 0, done: false, gaveUp: false, events: [],
  };
}

export const visitorsScore = (s: VisitorsState): number => s.score;

/** Choose option `choice` (0..2) for the waiting visitor. Out of range, in the gap or after the end: ignored. */
export function pickVisitor(s: VisitorsState, choice: number): { state: VisitorsState; event: PickEvent } {
  const v = s.visitor;
  if (s.done || !v || !Number.isInteger(choice) || choice < 0 || choice >= v.choices.length) return { state: s, event: 'ignored' };
  if (v.choices[choice] !== v.wanted) {
    // A wrong pick saves no time: the next visitor comes when it would have after a timeout.
    // It also costs wrongPenalty (floored at 0), so a blind guess is worth far less than a read one.
    const score = Math.max(0, s.score - R.wrongPenalty);
    return { state: { ...s, score, visitor: null, nextAt: v.arrivedAt + v.patience + R.gapMs }, event: 'oops' };
  }
  const leave = { visitor: null, nextAt: s.t + R.gapMs };
  const waited = s.t - v.arrivedAt;
  const quick = waited >= R.quickFromMs && waited <= v.patience / 2;
  const score = s.score + R.rightPoints + (quick ? R.quickBonus : 0);
  return { state: { ...s, ...leave, score, served: s.served + 1 }, event: 'yum' };
}

export function stepVisitors(s: VisitorsState, dtMs: number): VisitorsState {
  if (s.done) return { ...s, events: [] };
  let { t, visitor, nextAt, next } = s;
  let done: boolean = s.done;
  let gaveUp: boolean = s.gaveUp;
  const events: VisitorEvent[] = [];
  for (const slice of slices(dtMs)) {
    if (done) break;
    t += slice;
    if (visitor && t - visitor.arrivedAt >= visitor.patience) {
      events.push({ type: 'timeout', index: visitor.index });
      visitor = null;
      nextAt = t + R.gapMs;
    } else if (!visitor && t >= nextAt) {
      visitor = visitorAt(s.seed, next, t);
      events.push({ type: 'arrive', index: next });
      next++;
    }
    const end = endState(t, s.endAt, DURATION);
    done = end.done;
    gaveUp = end.gaveUp;
  }
  return { ...s, t, visitor, nextAt, next, done, gaveUp, events };
}
