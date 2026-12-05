import { DANCE_RULES as R, GAME_TUNING } from '../../data';
import { createRng } from '../rng';
import { endState, lerp, slices } from './common';

const DURATION = GAME_TUNING.dance.durationMs;

/** Each lane is a third of the field, so it sits straight above its button. */
export const LANE_W = R.fieldW / 3;
/** The lane holding canvas x (clamped to the field). */
export const laneOfX = (x: number): 0 | 1 | 2 => Math.min(2, Math.max(0, Math.floor(x / LANE_W))) as 0 | 1 | 2;

export interface Note { at: number; lane: 0 | 1 | 2 }
export type Judgement = 'great' | 'good' | 'miss';
export interface DanceEvent { type: Judgement; lane: number; index: number }
export interface DanceState {
  t: number; endAt: number; notes: readonly Note[];
  /** Per note: how it was judged, or null while still to come. */
  judged: readonly (Judgement | null)[];
  /** Presses in any lane before this time are ignored: a stray press sets it strayLockMs ahead. */
  lockedUntil: number;
  score: number; done: boolean; gaveUp: boolean;
  /** Misses from the last step only (a press's judgement comes back from hitLane). */
  events: DanceEvent[];
}

/** The chart: one note at a time, lane from the seed, gaps shrinking from gapStart to gapEnd. */
export function danceChart(seed: number): Note[] {
  const rng = createRng(seed);
  const last = DURATION - R.lastBeforeEnd;
  const out: Note[] = [];
  let at: number = R.firstAt;
  while (at <= last) {
    out.push({ at, lane: rng.int(3) as 0 | 1 | 2 });
    at += Math.round(lerp(R.gapStart, R.gapEnd, (at - R.firstAt) / (last - R.firstAt)));
  }
  return out;
}

export function newDance(seed: number, giveUp: number | null): DanceState {
  const notes = danceChart(seed);
  return {
    t: 0, endAt: Math.min(DURATION, giveUp ?? Infinity), notes, judged: notes.map(() => null), lockedUntil: 0,
    score: 0, done: false, gaveUp: false, events: [],
  };
}

export const danceScore = (s: DanceState): number => s.score;

/** A note's y on the canvas: 0 when it appears (fallMs early), hitY at its time, still falling after. */
export function noteY(n: Note, t: number): number {
  return ((t - (n.at - R.fallMs)) / R.fallMs) * R.hitY;
}

/**
 * Judge a press in `lane`. The reach looks forward: it consumes the nearest unjudged note in that lane from goodMs
 * behind to reachMs ahead (a note further behind has already been missed by stepDance). Within greatMs it is great,
 * within goodMs good, otherwise (an early press) that note is a miss, so mashing burns notes.
 * A late press, within reachMs after a note in its lane was judged a miss, is ignored: no lock, nothing consumed, so
 * one late press costs only its own note. Any other press with no note in reach is a stray: it scores nothing but
 * locks every lane for strayLockMs (presses while locked are ignored and don't extend it).
 */
export function hitLane(s: DanceState, lane: number): { state: DanceState; event: DanceEvent | null } {
  if (s.done || s.t < s.lockedUntil) return { state: s, event: null };
  let best = -1;
  let bestD = Infinity;
  let late = false;
  s.notes.forEach((n, i) => {
    if (n.lane !== lane) return;
    const ahead = n.at - s.t;
    if (s.judged[i] === 'miss' && ahead <= 0 && -ahead <= R.reachMs) late = true;
    if (s.judged[i] !== null || ahead < -R.goodMs || ahead > R.reachMs) return;
    const d = Math.abs(ahead);
    if (d < bestD) { best = i; bestD = d; }
  });
  if (best < 0 || (late && bestD > R.goodMs)) {
    if (late) return { state: s, event: null };
    return { state: { ...s, lockedUntil: s.t + R.strayLockMs }, event: null };
  }
  const type: Judgement = bestD <= R.greatMs ? 'great' : bestD <= R.goodMs ? 'good' : 'miss';
  const judged = [...s.judged];
  judged[best] = type;
  const score = s.score + (type === 'great' ? R.greatPoints : type === 'good' ? R.goodPoints : 0);
  return { state: { ...s, judged, score }, event: { type, lane, index: best } };
}

export function stepDance(s: DanceState, dtMs: number): DanceState {
  if (s.done) return { ...s, events: [] };
  let { t } = s;
  let done: boolean = s.done;
  let gaveUp: boolean = s.gaveUp;
  const judged = [...s.judged];
  const events: DanceEvent[] = [];
  for (const slice of slices(dtMs)) {
    if (done) break;
    t += slice;
    for (let i = 0; i < s.notes.length; i++) {
      const n = s.notes[i]!;
      if (n.at > t) break; // the chart is in time order
      if (judged[i] === null && t - n.at > R.goodMs) {
        judged[i] = 'miss';
        events.push({ type: 'miss', lane: n.lane, index: i });
      }
    }
    const end = endState(t, s.endAt, DURATION);
    done = end.done;
    gaveUp = end.gaveUp;
  }
  return { ...s, t, judged, done, gaveUp, events };
}
