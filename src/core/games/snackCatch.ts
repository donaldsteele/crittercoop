import { GAME_TUNING, SNACK_RULES as R } from '../../data';
import { createRng } from '../rng';
import { endState, lerp, slices } from './common';

const DURATION = GAME_TUNING['snack-catch'].durationMs;

export type SnackKind = 'snack' | 'star' | 'pebble';
/** face is 0..5 for a snack, 0 otherwise; speed is px/s. */
export interface SnackSpawn { at: number; x: number; kind: SnackKind; face: number; speed: number }
export interface FallingSnack extends SnackSpawn { y: number }
/** targetX (a pointer) wins over dir. */
export interface SnackInput { dir: -1 | 0 | 1; targetX: number | null }
export type SnackEvent = { type: 'catch' | 'star' | 'pebble' | 'miss'; x: number };
export interface SnackState {
  t: number; endAt: number; petX: number;
  /** Where snacks are caught (the top of the drawn pet) and how far either side of petX: see newSnackCatch. */
  catchY: number; catchRadius: number; schedule: readonly SnackSpawn[]; next: number; falling: FallingSnack[];
  score: number; caught: number; done: boolean; gaveUp: boolean;
  /** From the last step only. */
  events: SnackEvent[];
}

export function snackSchedule(seed: number): SnackSpawn[] {
  const rng = createRng(seed);
  const out: SnackSpawn[] = [];
  let at: number = R.firstAt;
  while (at <= DURATION - R.lastSpawnBeforeEnd) {
    const kind: SnackKind =
      at >= R.pebbleFromMs && rng.chance(R.pebbleChance) ? 'pebble' : rng.chance(R.starChance) ? 'star' : 'snack';
    const face = kind === 'snack' ? rng.int(6) : 0;
    const x = rng.range(R.minX, R.maxX);
    const speed = Math.round(lerp(R.fallStart, R.fallEnd, at / DURATION));
    out.push({ at, x, kind, face, speed });
    at += Math.round(lerp(R.gapStart, R.gapEnd, at / DURATION));
  }
  return out;
}

/**
 * A new game. `petSize` is the drawn pet's width and height in px (16 for a baby, 24 for adult art): a bigger pet's
 * head is higher and wider, so it catches that much higher and wider, and what you see is what catches.
 */
export function newSnackCatch(seed: number, giveUp: number | null, petSize = 16): SnackState {
  const grow = petSize - 16;
  return {
    t: 0, endAt: Math.min(DURATION, giveUp ?? Infinity), petX: R.fieldW / 2,
    catchY: R.catchY - grow, catchRadius: R.catchRadius + grow / 2,
    schedule: snackSchedule(seed), next: 0, falling: [], score: 0, caught: 0, done: false, gaveUp: false, events: [],
  };
}

function movePet(petX: number, slice: number, input: SnackInput): number {
  const reach = (R.petSpeed * slice) / 1000;
  let x = petX;
  if (input.targetX !== null) {
    const d = input.targetX - petX;
    x += Math.sign(d) * Math.min(Math.abs(d), reach);
  } else {
    x += input.dir * reach;
  }
  return Math.min(R.maxX, Math.max(R.minX, x));
}

export function stepSnack(s: SnackState, dtMs: number, input: SnackInput): SnackState {
  if (s.done) return { ...s, events: [] };
  let { t, petX, next, score, caught } = s;
  let done: boolean = s.done;
  let gaveUp: boolean = s.gaveUp;
  let falling = s.falling;
  const events: SnackEvent[] = [];
  for (const slice of slices(dtMs)) {
    if (done) break;
    petX = movePet(petX, slice, input);
    const live: FallingSnack[] = [...falling];
    while (next < s.schedule.length && s.schedule[next]!.at <= t) live.push({ ...s.schedule[next++]!, y: 0 });
    falling = [];
    for (const f of live) {
      const y = f.y + (f.speed * slice) / 1000;
      if (f.y < s.catchY && s.catchY <= y && Math.abs(f.x - petX) <= s.catchRadius) {
        if (f.kind === 'snack') { score += 1; caught += 1; events.push({ type: 'catch', x: f.x }); }
        else if (f.kind === 'star') { score += R.starPoints; caught += 1; events.push({ type: 'star', x: f.x }); }
        else { score = Math.max(0, score - R.pebblePenalty); events.push({ type: 'pebble', x: f.x }); }
      } else if (y > R.fieldH) {
        if (f.kind !== 'pebble') events.push({ type: 'miss', x: f.x });
      } else {
        falling.push({ ...f, y });
      }
    }
    t += slice;
    ({ done, gaveUp } = endState(t, s.endAt, DURATION));
  }
  return { ...s, t, petX, next, falling, score, caught, done, gaveUp, events };
}
