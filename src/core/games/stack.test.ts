import { describe, expect, it } from 'vitest';
import { GAME_TUNING, STACK_RULES as R } from '../../data';
import { gameTier } from './common';
import { dropRock, newStack, rocksLanded, stepStack, swingFor } from './stack';
import type { StackState } from './stack';

const DURATION = GAME_TUNING.stack.durationMs;
const ID = 8;
const SEED = 77;

/** Steps in 16 ms frames until the rock's left edge is within `tol` of the top's. */
function alignWith(s: StackState, tol: number): StackState {
  let cur = s;
  while (!cur.done && Math.abs(cur.rock.x - cur.stack[cur.stack.length - 1]!.x) > tol) cur = stepStack(cur, 16);
  return cur;
}
/** Drops only perfect rocks until the game ends. */
function perfectRun(seed: number): StackState {
  let s = newStack(seed, null);
  while (!s.done) {
    s = alignWith(s, 1);
    if (s.done) break;
    s = dropRock(s).state;
  }
  return s;
}

describe('stack core', () => {
  it('starts with a 48 px base and is the same for the same seed', () => {
    const s = newStack(SEED, null);
    expect(s.stack).toEqual([{ x: 36, w: R.baseW }]);
    expect(newStack(SEED, null)).toEqual(s);
    expect(swingFor(SEED, 0, 48)).not.toEqual(swingFor(SEED + 1, 0, 48));
    expect(swingFor(SEED, 3, 48).speed).toBe(R.speedStart + 3 * R.speedStep);
    expect(swingFor(SEED, 99, 48).speed).toBe(R.speedMax);
  });

  it('swings within 0 and fieldW - w and bounces', () => {
    let s = newStack(SEED, null);
    const seen = new Set<number>();
    for (let i = 0; i < 400; i++) {
      s = stepStack(s, 16);
      seen.add(s.rock.dir);
      expect(s.rock.x).toBeGreaterThanOrEqual(0);
      expect(s.rock.x).toBeLessThanOrEqual(R.fieldW - s.rock.w);
    }
    expect(seen.size).toBe(2);
  });

  it('a partial overlap trims the top to the overlap', () => {
    const s = { ...newStack(SEED, null), rock: { x: 50, w: 48, dir: 1 as const, speed: 50 } }; // top spans 36..84
    const { state, event } = dropRock(s);
    expect(event).toBe('land');
    expect(state.stack.at(-1)).toEqual({ x: 50, w: 34 });
    expect(state.score).toBe(1);
    expect(rocksLanded(state)).toBe(1);
  });

  it('a perfect drop keeps the full width and scores the bonus', () => {
    const s = { ...newStack(SEED, null), rock: { x: 37.5, w: 48, dir: 1 as const, speed: 50 } };
    const { state, event } = dropRock(s);
    expect(event).toBe('perfect');
    expect(state.stack.at(-1)).toEqual({ x: 36, w: 48 });
    expect(state.score).toBe(1 + R.perfectBonus);
    expect(state.rock.w).toBe(48);
  });

  it('a 1 px top can still be landed on with exact overlap, and perfect snapping keeps the width', () => {
    const base = newStack(SEED, null);
    const thin: StackState = { ...base, stack: [{ x: 36, w: 48 }, { x: 60, w: 1 }], rock: { x: 60, w: 1, dir: 1, speed: 50 } };
    const { state, event } = dropRock(thin);
    expect(event).toBe('perfect');
    expect(state.stack.at(-1)).toEqual({ x: 60, w: 1 });
    expect(state.done).toBe(false);
    // a 1 px rock offset by half a pixel overlaps by under a pixel: a miss
    expect(dropRock({ ...thin, rock: { x: 60.5, w: 1, dir: 1, speed: 50 } }).event).toBe('miss');
    // and so is one that does not touch
    expect(dropRock({ ...thin, rock: { x: 61, w: 1, dir: 1, speed: 50 } }).event).toBe('miss');
  });

  it('an overlap under 1 px is a miss', () => {
    const s = newStack(SEED, null); // top spans 36..84
    for (const x of [83.01, 83.5, 84 - 1e-9]) {
      const r = dropRock({ ...s, rock: { x, w: 48, dir: 1, speed: 50 } });
      expect(r.event).toBe('miss');
      expect(r.state.done).toBe(true);
    }
    expect(dropRock({ ...s, rock: { x: 83, w: 48, dir: 1, speed: 50 } }).state.stack.at(-1)).toEqual({ x: 83, w: 1 });
  });

  it('landed x and width are whole pixels, never 0 wide', () => {
    const s = newStack(SEED, null); // top spans 36..84
    for (let x = 0; x <= 72; x += 0.37) {
      const r = dropRock({ ...s, rock: { x, w: 48, dir: 1, speed: 50 } });
      if (r.event === 'miss') continue;
      const b = r.state.stack.at(-1)!;
      expect(Number.isInteger(b.x)).toBe(true);
      expect(Number.isInteger(b.w)).toBe(true);
      expect(b.w).toBeGreaterThanOrEqual(1);
      expect(b.x).toBeGreaterThanOrEqual(36);
      expect(b.x + b.w).toBeLessThanOrEqual(84);
    }
    expect(dropRock({ ...s, rock: { x: 50.4, w: 48, dir: 1, speed: 50 } }).state.stack.at(-1)).toEqual({ x: 50, w: 34 });
    expect(dropRock({ ...s, rock: { x: 20.6, w: 48, dir: 1, speed: 50 } }).state.stack.at(-1)).toEqual({ x: 36, w: 33 });
  });

  it('a miss ends the game without gaveUp, and drops after are ignored', () => {
    const s = { ...newStack(SEED, null), rock: { x: 0, w: 20, dir: 1 as const, speed: 50 } };
    const { state, event } = dropRock(s);
    expect(event).toBe('miss');
    expect(state.done).toBe(true);
    expect(state.gaveUp).toBe(false);
    expect(state.score).toBe(0);
    const again = dropRock(state);
    expect(again.event).toBe('ignored');
    expect(again.state).toBe(state);
  });

  it('ends at the duration, and earlier on a giveUp with gaveUp', () => {
    let s = newStack(SEED, null);
    for (let i = 0; i < 4000 && !s.done; i++) s = stepStack(s, 100);
    expect(s.done).toBe(true);
    expect(s.t).toBe(DURATION);
    expect(s.gaveUp).toBe(false);
    let g = newStack(SEED, 9000);
    for (let i = 0; i < 400 && !g.done; i++) g = stepStack(g, 100);
    expect(g.done).toBe(true);
    expect(g.gaveUp).toBe(true);
    expect(g.t).toBe(9000);
    expect(dropRock(g).event).toBe('ignored');
  });

  it('clamps a huge dt', () => {
    const s = stepStack(newStack(SEED, null), 1_000_000);
    expect(s.t).toBeGreaterThan(0);
    expect(s.t).toBeLessThan(1000);
    expect(s.done).toBe(false);
  });

  it('a scripted run of aligned drops reaches tier 2', () => {
    const s = perfectRun(SEED);
    expect(s.done).toBe(true);
    expect(s.stack.every((b) => b.w === R.baseW)).toBe(true);
    expect(gameTier(ID, s.score)).toBe(2);
    expect(s.score).toBeGreaterThanOrEqual(GAME_TUNING.stack.tiers[1]);
    expect(rocksLanded(s)).toBeGreaterThanOrEqual(10);
  });

  it('a sloppy run (drops within 10 px) thins the tower and ends early on tier 0', () => {
    let s = newStack(SEED, null);
    while (!s.done) {
      s = alignWith(s, 10);
      if (s.done) break;
      s = dropRock(s).state;
    }
    expect(s.t).toBeLessThan(DURATION);
    expect(s.gaveUp).toBe(false);
    expect(gameTier(ID, s.score)).toBe(0);
  });
});
