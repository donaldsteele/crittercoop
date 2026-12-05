import { BOP_RULES as R, GAME_TUNING } from '../../data';
import { createRng } from '../rng';
import { endState, lerp, slices } from './common';

const DURATION = GAME_TUNING.bop.durationMs;

export type BopKind = 'mole' | 'bee';
export interface Popup { hole: number; at: number; upMs: number; kind: BopKind }
/** wait: not yet up. up: showing. bopped: hit. gone: went down by itself. */
export type BopFate = 'wait' | 'up' | 'bopped' | 'gone';
export type BopEvent = { type: 'up'; hole: number; kind: BopKind } | { type: 'duck'; hole: number };
export type BopResult = 'bop' | 'sting' | 'empty' | 'locked' | 'ignored';

export interface BopState {
  t: number; endAt: number;
  schedule: readonly Popup[];
  /** Per schedule entry. */
  fate: readonly BopFate[];
  /** Per hole: an empty bop locks it until this time; bops before then do nothing. */
  lockedUntil: readonly number[];
  score: number; done: boolean; gaveUp: boolean;
  events: BopEvent[];
}

/** The whole schedule, seeded and sorted by `at`: the same seed always gives the same pop-ups. */
export function bopSchedule(seed: number): Popup[] {
  const rng = createRng(seed);
  const out: Popup[] = [];
  let at: number = R.firstAt;
  for (;;) {
    const f = Math.min(1, at / DURATION);
    const upMs = Math.round(lerp(R.upStart, R.upEnd, f));
    if (at + upMs > DURATION) break;
    const active = out.filter((p) => p.at + p.upMs > at);
    if (active.length >= R.maxUp) {
      at = Math.min(...active.map((p) => p.at + p.upMs)); // wait for a hole to free up
      continue;
    }
    const free = Array.from({ length: R.holes }, (_, h) => h).filter((h) => !active.some((p) => p.hole === h));
    const hole = free[rng.int(free.length)]!;
    const kind: BopKind = at >= R.beeFrom && rng.chance(R.beeChance) ? 'bee' : 'mole';
    out.push({ hole, at, upMs, kind });
    at += Math.round(lerp(R.gapStart, R.gapEnd, f) * (0.8 + 0.4 * rng.next()));
  }
  return out;
}

export function newBop(seed: number, giveUp: number | null): BopState {
  const schedule = bopSchedule(seed);
  return {
    t: 0, endAt: Math.min(DURATION, giveUp ?? Infinity), schedule, fate: schedule.map(() => 'wait' as const),
    lockedUntil: Array.from({ length: R.holes }, () => 0),
    score: 0, done: false, gaveUp: false, events: [],
  };
}

export const bopScore = (s: BopState): number => s.score;

/** What is up in each hole right now: 'mole', 'bee' or null. */
export function holesUp(s: BopState): (BopKind | null)[] {
  const out: (BopKind | null)[] = Array.from({ length: R.holes }, () => null);
  s.schedule.forEach((p, i) => { if (s.fate[i] === 'up') out[p.hole] = p.kind; });
  return out;
}

export function stepBop(s: BopState, dtMs: number): BopState {
  if (s.done) return { ...s, events: [] };
  const cur = { ...s, fate: [...s.fate] as BopFate[], events: [] as BopEvent[] };
  for (const slice of slices(dtMs)) {
    cur.t += slice;
    cur.schedule.forEach((p, i) => {
      if (cur.fate[i] === 'wait' && cur.t >= p.at) {
        cur.fate[i] = 'up';
        cur.events.push({ type: 'up', hole: p.hole, kind: p.kind });
      }
      if (cur.fate[i] === 'up' && cur.t >= p.at + p.upMs) {
        cur.fate[i] = 'gone';
        if (p.kind === 'mole') cur.events.push({ type: 'duck', hole: p.hole });
      }
    });
    const end = endState(cur.t, cur.endAt, DURATION);
    cur.done = end.done;
    cur.gaveUp = end.gaveUp;
    if (cur.done) break;
  }
  return cur;
}

/**
 * The player bops a hole. A mole scores and ducks, a bee costs points and ducks. An empty hole scores nothing but
 * locks that hole for emptyLockMs: a bop on a locked hole does nothing ('locked'), even if a mole is up in it by then.
 */
export function bopHole(s: BopState, hole: number): { state: BopState; event: BopResult } {
  if (s.done || !Number.isInteger(hole) || hole < 0 || hole >= R.holes) return { state: s, event: 'ignored' };
  if (s.t < s.lockedUntil[hole]!) return { state: s, event: 'locked' };
  const i = s.schedule.findIndex((p, k) => p.hole === hole && s.fate[k] === 'up');
  if (i < 0) {
    const lockedUntil = [...s.lockedUntil];
    lockedUntil[hole] = s.t + R.emptyLockMs;
    return { state: { ...s, lockedUntil, score: Math.max(0, s.score - R.emptyPenalty), events: [] }, event: 'empty' };
  }
  const fate = [...s.fate];
  fate[i] = 'bopped';
  const mole = s.schedule[i]!.kind === 'mole';
  const score = mole ? s.score + R.molePoints : Math.max(0, s.score - R.beePenalty);
  return { state: { ...s, fate, score, events: [] }, event: mole ? 'bop' : 'sting' };
}
