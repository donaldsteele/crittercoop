import { GAME_TUNING, STACK_RULES as R } from '../../data';
import { hash32 } from '../hash';
import { createRng } from '../rng';
import { endState, slices } from './common';

const DURATION = GAME_TUNING.stack.durationMs;

/** A rock in field px: left edge x and width w. */
export interface Block { x: number; w: number }
export interface Swing extends Block { dir: 1 | -1; speed: number }
export type StackEvent = 'land' | 'perfect' | 'miss' | 'ignored';

export interface StackState {
  seed: number;
  t: number; endAt: number;
  /** Base first. */
  stack: readonly Block[];
  rock: Swing;
  score: number; done: boolean; gaveUp: boolean;
}

/** The swinging rock for the `index`th rock (0 is the first on the base): side, position and speed are seeded. */
export function swingFor(seed: number, index: number, w: number): Swing {
  const rng = createRng(hash32('stack', seed, index));
  const range = R.fieldW - w;
  return {
    x: rng.int(Math.floor(range) + 1), w, dir: rng.chance(0.5) ? 1 : -1,
    speed: Math.min(R.speedMax, R.speedStart + R.speedStep * index),
  };
}

export function newStack(seed: number, giveUp: number | null): StackState {
  return {
    seed, t: 0, endAt: Math.min(DURATION, giveUp ?? Infinity),
    stack: [{ x: (R.fieldW - R.baseW) / 2, w: R.baseW }],
    rock: swingFor(seed, 0, R.baseW), score: 0, done: false, gaveUp: false,
  };
}

/** Rocks landed (the base doesn't count). */
export const rocksLanded = (s: StackState): number => s.stack.length - 1;
export const stackScore = (s: StackState): number => s.score;

export function stepStack(s: StackState, dtMs: number): StackState {
  if (s.done) return s;
  let t = s.t;
  let done: boolean = s.done;
  let gaveUp: boolean = s.gaveUp;
  let { x, dir } = s.rock;
  const max = R.fieldW - s.rock.w;
  for (const slice of slices(dtMs)) {
    if (done) break;
    x += (dir * s.rock.speed * slice) / 1000;
    if (x > max) { x = 2 * max - x; dir = -1; }
    if (x < 0) { x = -x; dir = 1; }
    x = Math.min(max, Math.max(0, x));
    t += slice;
    ({ done, gaveUp } = endState(t, s.endAt, DURATION));
  }
  return { ...s, t, done, gaveUp, rock: { ...s.rock, x, dir } };
}

/** Drops the rock onto the top at once; the next rock's swing is seeded by its index. */
export function dropRock(s: StackState): { state: StackState; event: StackEvent } {
  if (s.done) return { state: s, event: 'ignored' };
  const top = s.stack[s.stack.length - 1]!;
  const left = Math.max(top.x, s.rock.x);
  const overlap = Math.min(top.x + top.w, s.rock.x + s.rock.w) - left;
  // Under a pixel of overlap is a miss, so a landed rock is always at least 1 px wide.
  if (overlap < 1) return { state: { ...s, done: true, gaveUp: false }, event: 'miss' };
  const perfect = Math.abs(s.rock.x - top.x) <= R.perfectPx;
  // Whole pixels: both edges are rounded (the top's are whole already), so it stays within the top and is >= 1 wide.
  const x = Math.round(left);
  const landed: Block = perfect ? { x: top.x, w: top.w } : { x, w: Math.round(left + overlap) - x };
  const stack = [...s.stack, landed];
  return {
    state: { ...s, stack, score: s.score + 1 + (perfect ? R.perfectBonus : 0), rock: swingFor(s.seed, stack.length - 1, landed.w) },
    event: perfect ? 'perfect' : 'land',
  };
}
