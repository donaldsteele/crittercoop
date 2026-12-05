import { BERRY_RULES as R, KITCHEN_TUNING } from '../../data';
import { createRng } from '../rng';
import { lerp, slices } from './common';

const DURATION = KITCHEN_TUNING['berry-patch'].durationMs;

/** A berry: grows in `bush` from `at`, ripe from at + growMs for ripeMs. */
export interface Berry { bush: number; at: number; ripeMs: number }
/** wait: not yet there. grow: unripe. ripe: pickable. picked: scored. gone: rotted unpicked. */
export type BerryFate = 'wait' | 'grow' | 'ripe' | 'picked' | 'gone';
export type BerryEvent = { type: 'grow' | 'ripe' | 'gone' | 'pick' | 'miss'; bush: number };

export interface BerryPatchState {
  t: number;
  schedule: readonly Berry[];
  /** Per schedule entry. */
  fate: readonly BerryFate[];
  /** Per bush: a wrong tap locks it until this time; taps before then do nothing. */
  lockedUntil: readonly number[];
  score: number; done: boolean;
  events: BerryEvent[];
}

/** The whole schedule, one berry at a time, seeded: the same seed always gives the same berries. */
export function berryPatchSchedule(seed: number): Berry[] {
  const rng = createRng(seed);
  const out: Berry[] = [];
  let at: number = R.firstAt;
  let last = -1;
  for (;;) {
    const f = Math.min(1, at / DURATION);
    const ripeMs = Math.round(lerp(R.ripeStart, R.ripeEnd, f));
    if (at + R.growMs + ripeMs > DURATION) break;
    const free = Array.from({ length: R.bushes }, (_, b) => b).filter((b) => b !== last);
    last = free[rng.int(free.length)]!;
    out.push({ bush: last, at, ripeMs });
    at += R.growMs + ripeMs + Math.round(lerp(R.gapStart, R.gapEnd, f) * (0.8 + 0.4 * rng.next()));
  }
  return out;
}

export function newBerryPatch(seed: number): BerryPatchState {
  const schedule = berryPatchSchedule(seed);
  return {
    t: 0, schedule, fate: schedule.map(() => 'wait' as const),
    lockedUntil: Array.from({ length: R.bushes }, () => 0),
    score: 0, done: false, events: [],
  };
}

/** What each bush shows right now: an unripe berry, a ripe one, or nothing. */
export function bushesNow(s: BerryPatchState): ('grow' | 'ripe' | null)[] {
  const out: ('grow' | 'ripe' | null)[] = Array.from({ length: R.bushes }, () => null);
  s.schedule.forEach((b, i) => {
    const f = s.fate[i];
    if (f === 'grow' || f === 'ripe') out[b.bush] = f;
  });
  return out;
}

export function stepBerryPatch(s: BerryPatchState, dtMs: number): BerryPatchState {
  if (s.done) return { ...s, events: [] };
  const cur = { ...s, fate: [...s.fate] as BerryFate[], events: [] as BerryEvent[] };
  for (const slice of slices(dtMs)) {
    cur.t += slice;
    cur.schedule.forEach((b, i) => {
      if (cur.fate[i] === 'wait' && cur.t >= b.at) {
        cur.fate[i] = 'grow';
        cur.events.push({ type: 'grow', bush: b.bush });
      }
      if (cur.fate[i] === 'grow' && cur.t >= b.at + R.growMs) {
        cur.fate[i] = 'ripe';
        cur.events.push({ type: 'ripe', bush: b.bush });
      }
      if (cur.fate[i] === 'ripe' && cur.t >= b.at + R.growMs + b.ripeMs) {
        cur.fate[i] = 'gone';
        cur.events.push({ type: 'gone', bush: b.bush });
      }
    });
    cur.done = cur.t >= DURATION;
    if (cur.done) break;
  }
  return cur;
}

/**
 * The player taps a bush. A ripe berry scores and is picked. An unripe berry or an empty bush costs missPenalty
 * (floored at 0) and locks that bush for lockMs. The result is in `events` ('pick' or 'miss'). A tap that does
 * nothing (a locked bush, a bad index, a finished game) returns the same state.
 */
export function berryPatchInput(s: BerryPatchState, bush: number): BerryPatchState {
  if (s.done || !Number.isInteger(bush) || bush < 0 || bush >= R.bushes) return s;
  if (s.t < s.lockedUntil[bush]!) return s;
  const i = s.schedule.findIndex((b, k) => b.bush === bush && (s.fate[k] === 'ripe'));
  if (i >= 0) {
    const fate = [...s.fate];
    fate[i] = 'picked';
    return { ...s, fate, score: s.score + R.ripePoints, events: [{ type: 'pick', bush }] };
  }
  const lockedUntil = [...s.lockedUntil];
  lockedUntil[bush] = s.t + R.lockMs;
  return { ...s, lockedUntil, score: Math.max(0, s.score - R.missPenalty), events: [{ type: 'miss', bush }] };
}
