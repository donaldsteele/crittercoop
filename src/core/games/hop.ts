import { GAME_TUNING, HOP_RULES as R } from '../../data';
import { createRng } from '../rng';
import { endState, lerp, slices } from './common';

const DURATION = GAME_TUNING.hop.durationMs;
const PET_LEFT = R.petX - R.petW / 2;
const PET_RIGHT = R.petX + R.petW / 2;

export type ObstacleKind = 'log' | 'rock';
/** Enters at x = fieldW at time `at`; speed is px/s. */
export interface Obstacle { at: number; kind: ObstacleKind; speed: number }
export type HopEvent = { type: 'jump' | 'land' | 'pass' | 'bump' };
export interface HopState {
  t: number; endAt: number;
  /** Height above the ground, never negative. */
  y: number; vy: number;
  bufferedUntil: number | null; schedule: readonly Obstacle[];
  /** Per obstacle: passed or bumped. */
  resolved: readonly boolean[];
  hearts: number; invulnUntil: number; score: number; done: boolean; gaveUp: boolean;
  /** From the last step only. */
  events: HopEvent[];
}

export function hopSchedule(seed: number): Obstacle[] {
  const rng = createRng(seed);
  const out: Obstacle[] = [];
  let at: number = R.firstAt;
  while (at < DURATION) {
    const f = at / DURATION;
    const kind: ObstacleKind = rng.chance(0.5) ? 'log' : 'rock';
    out.push({ at, kind, speed: Math.round(lerp(R.speedStart, R.speedEnd, f)) });
    at += rng.range(
      Math.round(lerp(R.gapStart[0], R.gapEnd[0], f)),
      Math.round(lerp(R.gapStart[1], R.gapEnd[1], f)),
    );
  }
  return out;
}

export function obstacleX(o: Obstacle, t: number): number {
  return R.fieldW - (o.speed * (t - o.at)) / 1000;
}

export function newHop(seed: number, giveUp: number | null): HopState {
  const schedule = hopSchedule(seed);
  return {
    t: 0, endAt: Math.min(DURATION, giveUp ?? Infinity), y: 0, vy: 0, bufferedUntil: null,
    schedule, resolved: schedule.map(() => false), hearts: R.hearts, invulnUntil: 0,
    score: 0, done: false, gaveUp: false, events: [],
  };
}

export function stepHop(s: HopState, dtMs: number, pressed: boolean): HopState {
  if (s.done) return { ...s, events: [] };
  let { t, y, vy, bufferedUntil, hearts, invulnUntil, score } = s;
  let done: boolean = s.done;
  let gaveUp: boolean = s.gaveUp;
  const resolved = [...s.resolved];
  const events: HopEvent[] = [];
  if (pressed) bufferedUntil = t + R.jumpBufferMs;
  for (const slice of slices(dtMs)) {
    if (done) break;
    if (y === 0 && bufferedUntil !== null && bufferedUntil >= t) {
      vy = R.jumpV;
      bufferedUntil = null;
      events.push({ type: 'jump' });
    }
    if (y > 0 || vy > 0) {
      vy -= (R.gravity * slice) / 1000;
      y = Math.max(0, y + (vy * slice) / 1000);
      if (y === 0) { vy = 0; events.push({ type: 'land' }); }
    }
    t += slice;
    for (let i = 0; i < s.schedule.length; i++) {
      const o = s.schedule[i]!;
      if (resolved[i] || o.at > t) continue;
      const x = obstacleX(o, t);
      const box = R[o.kind];
      if (x < PET_RIGHT && x + box.w > PET_LEFT && y < box.h) {
        resolved[i] = true;
        if (t >= invulnUntil) {
          hearts -= 1;
          invulnUntil = t + R.invulnMs;
          events.push({ type: 'bump' });
        }
      } else if (x + box.w < PET_LEFT) {
        resolved[i] = true;
        score += 1;
        events.push({ type: 'pass' });
      }
    }
    const end = endState(t, s.endAt, DURATION);
    done = hearts === 0 || end.done;
    gaveUp = end.gaveUp;
  }
  return { ...s, t, y, vy, bufferedUntil, resolved, hearts, invulnUntil, score, done, gaveUp, events };
}
