import { KITCHEN_TUNING, STIR_RULES as R } from '../../data';
import { createRng } from '../rng';
import { lerp, slices } from './common';

const DURATION = KITCHEN_TUNING.stir.durationMs;

/** The four arrows: 0 left, 1 up, 2 right, 3 down. */
export type Arrow = 0 | 1 | 2 | 3;
export const ARROW_NAMES = ['Left', 'Up', 'Right', 'Down'] as const;

export interface Stroke { at: number; arrow: Arrow }
export type Judgement = 'great' | 'good' | 'miss';
export interface StirEvent { type: Judgement; index: number }
export interface StirState {
  t: number; strokes: readonly Stroke[];
  /** Per stroke: how it was judged, or null while still to come. */
  judged: readonly (Judgement | null)[];
  /** Presses before this time are ignored: a wrong or stray press sets it strayLockMs ahead. */
  lockedUntil: number;
  score: number; done: boolean;
  /** Misses from the last step, or the judgement of the last press. */
  events: StirEvent[];
}

/** The stirring order: one arrow at a time, seeded, with gaps quickening from gapStart to gapEnd. */
export function stirStrokes(seed: number): Stroke[] {
  const rng = createRng(seed);
  const last = DURATION - R.lastBeforeEnd;
  const out: Stroke[] = [];
  let at: number = R.firstAt;
  while (at <= last) {
    out.push({ at, arrow: rng.int(4) as Arrow });
    at += Math.round(lerp(R.gapStart, R.gapEnd, (at - R.firstAt) / (last - R.firstAt)));
  }
  return out;
}

export function newStir(seed: number): StirState {
  const strokes = stirStrokes(seed);
  return { t: 0, strokes, judged: strokes.map(() => null), lockedUntil: 0, score: 0, done: false, events: [] };
}

/** The stroke to stir next: the first one not yet judged, or -1 when the sequence is over. */
export const currentStroke = (s: StirState): number => s.judged.indexOf(null);

/**
 * Close-in of the ring round the current arrow: 1 when the stroke has just come up, 0 at its time (and below 0 after).
 * The view draws the ring from this.
 */
export function ringAt(s: StirState, index: number): number {
  const n = s.strokes[index];
  return n ? (n.at - s.t) / R.ringMs : 0;
}

/**
 * Judge a press of `arrow`. Only the current stroke counts. From goodMs behind to reachMs ahead of its time, the right
 * arrow within greatMs is great, within goodMs good, and otherwise (an early press) a miss that uses the stroke up.
 * A wrong arrow in that reach, or any press with no stroke in reach, scores nothing but locks all four arrows for
 * strayLockMs (presses while locked are ignored and don't extend it). Cycling the arrows blindly therefore lands a
 * hit about one press in four and is locked out after each of the others.
 */
export function stirInput(s: StirState, arrow: Arrow): StirState {
  if (s.done || s.t < s.lockedUntil) return { ...s, events: [] };
  const i = currentStroke(s);
  const n = s.strokes[i];
  const ahead = n ? n.at - s.t : Infinity;
  if (!n || ahead < -R.goodMs || ahead > R.reachMs || n.arrow !== arrow) {
    return { ...s, lockedUntil: s.t + R.strayLockMs, events: [] };
  }
  const d = Math.abs(ahead);
  const type: Judgement = d <= R.greatMs ? 'great' : d <= R.goodMs ? 'good' : 'miss';
  const judged = [...s.judged];
  judged[i] = type;
  const score = s.score + (type === 'great' ? R.greatPoints : type === 'good' ? R.goodPoints : 0);
  return { ...s, judged, score, events: [{ type, index: i }] };
}

export function stepStir(s: StirState, dtMs: number): StirState {
  if (s.done) return { ...s, events: [] };
  let { t } = s;
  let done: boolean = s.done;
  const judged = [...s.judged];
  const events: StirEvent[] = [];
  for (const slice of slices(dtMs)) {
    if (done) break;
    t += slice;
    for (let i = 0; i < s.strokes.length; i++) {
      const n = s.strokes[i]!;
      if (n.at > t) break; // in time order
      if (judged[i] === null && t - n.at > R.goodMs) {
        judged[i] = 'miss';
        events.push({ type: 'miss', index: i });
      }
    }
    done = t >= DURATION;
  }
  return { ...s, t, judged, done, events };
}
