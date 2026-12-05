import { KITCHEN_TUNING, POND_RULES as R } from '../../data';
import { createRng } from '../rng';
import { lerp, slices } from './common';

const DURATION = KITCHEN_TUNING.pond.durationMs;
/** More zones than a round can use: one per catch. */
const ZONES = 80;

export type PondEvent = { type: 'bite' | 'catch' | 'miss' };

export interface PondState {
  t: number;
  /** The marker's place on the bar, 0..1, and which way it is sweeping (1 towards 1, -1 towards 0). */
  pos: number;
  dir: 1 | -1;
  /** Seeded zone centres, one per fish: the n-th fish bites at zones[n]. */
  zones: readonly number[];
  caught: number;
  /** Until this time no fish bites (the last one is being reeled in), and Cast does nothing. */
  biteAt: number;
  /** After a miss Cast does nothing until this time. */
  lockedUntil: number;
  score: number; done: boolean;
  events: PondEvent[];
}

/** Where each fish bites, seeded and kept clear of the bar's ends so the whole zone fits. The same seed gives the same fish. */
export function pondZones(seed: number): number[] {
  const rng = createRng(seed);
  const half = R.widthStart / 2;
  return Array.from({ length: ZONES }, () => half + rng.next() * (1 - 2 * half));
}

export function newPond(seed: number): PondState {
  const zones = pondZones(seed);
  return {
    t: 0, pos: 0, dir: 1, zones, caught: 0, biteAt: R.firstBiteMs, lockedUntil: 0,
    score: 0, done: false, events: [],
  };
}

const progress = (t: number): number => Math.min(1, t / DURATION);
export const pondSpeed = (t: number): number => lerp(R.speedStart, R.speedEnd, progress(t));
export const pondWidth = (t: number): number => lerp(R.widthStart, R.widthEnd, progress(t));

/** The bite zone right now as a centre and width, or null while no fish is biting. */
export function zoneNow(s: PondState): { centre: number; width: number } | null {
  if (s.t < s.biteAt) return null;
  return { centre: s.zones[s.caught % ZONES]!, width: pondWidth(s.t) };
}

export function stepPond(s: PondState, dtMs: number): PondState {
  if (s.done) return { ...s, events: [] };
  const cur = { ...s, events: [] as PondEvent[] };
  for (const slice of slices(dtMs)) {
    const before = cur.t;
    cur.t += slice;
    let pos = cur.pos + cur.dir * pondSpeed(cur.t) * (slice / 1000);
    if (pos > 1) { pos = 2 - pos; cur.dir = -1; }
    if (pos < 0) { pos = -pos; cur.dir = 1; }
    cur.pos = pos;
    if (before < cur.biteAt && cur.t >= cur.biteAt) cur.events.push({ type: 'bite' });
    cur.done = cur.t >= DURATION;
    if (cur.done) break;
  }
  return cur;
}

/**
 * The player casts. With a fish biting, a marker inside the zone catches it (scores catchPoints, the zone goes away
 * for reelMs); outside it is a miss (costs missPenalty, floored at 0, and locks Cast for lockMs). While no fish bites
 * or Cast is locked, or after the game, the same state comes back. The result is in `events` ('catch' or 'miss').
 */
export function pondInput(s: PondState): PondState {
  if (s.done || s.t < s.lockedUntil) return s;
  const z = zoneNow(s);
  if (!z) return s;
  if (Math.abs(s.pos - z.centre) <= z.width / 2) {
    return { ...s, caught: s.caught + 1, biteAt: s.t + R.reelMs, score: s.score + R.catchPoints, events: [{ type: 'catch' }] };
  }
  return { ...s, lockedUntil: s.t + R.lockMs, score: Math.max(0, s.score - R.missPenalty), events: [{ type: 'miss' }] };
}
