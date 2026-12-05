import { FORAGE_RULES as R, KITCHEN_TUNING } from '../../data';
import { createRng } from '../rng';
import { lerp, slices } from './common';

const DURATION = KITCHEN_TUNING.forage.durationMs;

export type PeekKind = 'mushroom' | 'beetle' | 'thorn';
/** Something peeking out of tuft `cell` from `at` for `ms`. */
export interface Peek { cell: number; at: number; ms: number; kind: PeekKind }
/** wait: not yet there. up: showing. hit: tapped. gone: hid again, untapped. */
export type PeekFate = 'wait' | 'up' | 'hit' | 'gone';
export type ForageEvent =
  | { type: 'peek' | 'hide' | 'miss'; cell: number; kind?: PeekKind }
  | { type: 'hit' | 'thorn'; cell: number; kind: PeekKind };

export interface ForageState {
  t: number;
  schedule: readonly Peek[];
  /** Per schedule entry. */
  fate: readonly PeekFate[];
  /** Per tuft: what is peeking out right now, if anything. */
  up: readonly (PeekKind | null)[];
  /** Per tuft: a wrong tap locks it until this time; taps before then do nothing. */
  lockedUntil: readonly number[];
  score: number; done: boolean;
  events: ForageEvent[];
}

/** How long a peek stays out, at `at` ms into the round: shorter later, and shortest for beetles. */
function windowMs(kind: PeekKind, at: number): number {
  const f = Math.min(1, at / DURATION);
  const [a, b] = kind === 'beetle' ? [R.beetleStart, R.beetleEnd] : [R.stayStart, R.stayEnd];
  return Math.round(lerp(a, b, f));
}

/**
 * The whole schedule, seeded: the same seed always gives the same peeks. Several can be out at once, on different
 * tufts, and a tuft rests restMs after a peek before it can have another.
 */
export function forageSchedule(seed: number): Peek[] {
  const rng = createRng(seed);
  const out: Peek[] = [];
  const freeAt = Array.from({ length: R.tufts }, () => 0);
  let at: number = R.firstAt;
  let last = -1;
  for (;;) {
    const f = Math.min(1, at / DURATION);
    const roll = rng.next();
    const kind: PeekKind = roll < R.thornShare ? 'thorn' : roll < R.thornShare + R.beetleShare ? 'beetle' : 'mushroom';
    const ms = windowMs(kind, at);
    if (at + ms > DURATION) break;
    const free = Array.from({ length: R.tufts }, (_, c) => c).filter((c) => c !== last && freeAt[c]! <= at);
    if (free.length > 0) {
      last = free[rng.int(free.length)]!;
      out.push({ cell: last, at, ms, kind });
      freeAt[last] = at + ms + R.restMs;
    }
    at += Math.round(lerp(R.gapStart, R.gapEnd, f) * (0.8 + 0.4 * rng.next()));
  }
  return out;
}

export function newForage(seed: number): ForageState {
  const schedule = forageSchedule(seed);
  return {
    t: 0, schedule, fate: schedule.map(() => 'wait' as const),
    up: Array.from({ length: R.tufts }, () => null),
    lockedUntil: Array.from({ length: R.tufts }, () => 0),
    score: 0, done: false, events: [],
  };
}

export function stepForage(s: ForageState, dtMs: number): ForageState {
  if (s.done) return { ...s, events: [] };
  const cur = { ...s, fate: [...s.fate] as PeekFate[], up: [...s.up] as (PeekKind | null)[], events: [] as ForageEvent[] };
  for (const slice of slices(dtMs)) {
    cur.t += slice;
    cur.schedule.forEach((p, i) => {
      if (cur.fate[i] === 'wait' && cur.t >= p.at) {
        cur.fate[i] = 'up';
        cur.up[p.cell] = p.kind;
        cur.events.push({ type: 'peek', cell: p.cell, kind: p.kind });
      }
      if (cur.fate[i] === 'up' && cur.t >= p.at + p.ms) {
        cur.fate[i] = 'gone';
        cur.up[p.cell] = null;
        cur.events.push({ type: 'hide', cell: p.cell, kind: p.kind });
      }
    });
    cur.done = cur.t >= DURATION;
    if (cur.done) break;
  }
  return cur;
}

/**
 * The player taps a tuft. A mushroom or a beetle scores (mushroomPoints, beetlePoints) and goes. A thorn costs
 * thornPenalty and an empty tuft costs missPenalty (both floored at 0), and either locks that tuft for lockMs. The
 * result is in `events` ('hit', 'thorn' or 'miss'). A tap that does nothing (a locked tuft, a bad index, a finished
 * game) returns the same state.
 */
export function forageInput(s: ForageState, cell: number): ForageState {
  if (s.done || !Number.isInteger(cell) || cell < 0 || cell >= R.tufts) return s;
  if (s.t < s.lockedUntil[cell]!) return s;
  const i = s.schedule.findIndex((p, k) => p.cell === cell && s.fate[k] === 'up');
  const up = [...s.up];
  const lockedUntil = [...s.lockedUntil];
  if (i >= 0) {
    const p = s.schedule[i]!;
    const fate = [...s.fate];
    fate[i] = 'hit';
    up[cell] = null;
    if (p.kind !== 'thorn') {
      const pts = p.kind === 'beetle' ? R.beetlePoints : R.mushroomPoints;
      return { ...s, fate, up, score: s.score + pts, events: [{ type: 'hit', kind: p.kind, cell }] };
    }
    lockedUntil[cell] = s.t + R.lockMs;
    return { ...s, fate, up, lockedUntil, score: Math.max(0, s.score - R.thornPenalty), events: [{ type: 'thorn', kind: 'thorn', cell }] };
  }
  lockedUntil[cell] = s.t + R.lockMs;
  return { ...s, lockedUntil, score: Math.max(0, s.score - R.missPenalty), events: [{ type: 'miss', cell }] };
}
