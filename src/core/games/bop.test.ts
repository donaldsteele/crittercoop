import { describe, expect, it } from 'vitest';
import { BOP_RULES as R, GAME_TUNING } from '../../data';
import { bopHole, bopSchedule, bopScore, holesUp, newBop, stepBop } from './bop';
import type { BopState } from './bop';
import { gameTier } from './common';

const DURATION = GAME_TUNING.bop.durationMs;
const ID = 7;
const SEED = 99;

function runTo(s: BopState, to: number): BopState {
  let cur = s;
  while (!cur.done && cur.t < to) cur = stepBop(cur, Math.min(16, to - cur.t));
  return cur;
}
/** Plays the schedule: bops every mole `delay` ms after it pops. */
function perfectRun(seed: number, delay: number): BopState {
  let s = newBop(seed, null);
  for (const p of s.schedule.filter((q) => q.kind === 'mole')) {
    s = runTo(s, p.at + delay);
    s = bopHole(s, p.hole).state;
  }
  return runTo(s, DURATION);
}

describe('bop schedule', () => {
  it('is the same for the same seed and differs between seeds', () => {
    expect(bopSchedule(SEED)).toEqual(bopSchedule(SEED));
    expect(bopSchedule(SEED)).not.toEqual(bopSchedule(SEED + 1));
  });
  it.each([1, 2, 3, 77, 4242])('seed %i: sorted, at most 2 up, never overlapping in a hole, ends in time', (seed) => {
    const sch = bopSchedule(seed);
    expect(sch.length).toBeGreaterThan(30);
    for (let i = 0; i < sch.length; i++) {
      const p = sch[i]!;
      if (i > 0) expect(p.at).toBeGreaterThanOrEqual(sch[i - 1]!.at);
      expect(p.at + p.upMs).toBeLessThanOrEqual(DURATION);
      const others = sch.filter((q, j) => j !== i && q.at <= p.at && q.at + q.upMs > p.at);
      expect(others.length).toBeLessThan(R.maxUp);
      expect(others.some((q) => q.hole === p.hole)).toBe(false);
      if (p.at < R.beeFrom) expect(p.kind).toBe('mole');
    }
  });
  it('shrinks upMs from about 1100 to 600 and has about 20% bees after 8 s', () => {
    const sch = bopSchedule(SEED);
    expect(sch[0]!.upMs).toBeGreaterThan(1000);
    expect(sch.at(-1)!.upMs).toBeLessThan(700);
    const late = sch.filter((p) => p.at >= R.beeFrom);
    const bees = late.filter((p) => p.kind === 'bee').length;
    expect(bees).toBeGreaterThan(0);
    expect(bees / late.length).toBeLessThan(0.4);
  });
});

describe('bopHole', () => {
  it('scores a mole and sends it down at once', () => {
    let s = newBop(SEED, null);
    const p = s.schedule.find((q) => q.kind === 'mole')!;
    s = runTo(s, p.at + 50);
    expect(holesUp(s)[p.hole]).toBe('mole');
    const r = bopHole(s, p.hole);
    expect(r.event).toBe('bop');
    expect(bopScore(r.state)).toBe(1);
    expect(holesUp(r.state)[p.hole]).toBeNull();
    expect(bopHole(r.state, p.hole).event).toBe('empty');
    expect(bopScore(bopHole(r.state, p.hole).state)).toBe(1 - R.emptyPenalty);
  });
  it('costs 2 for a bee (floored at 0) and sends it down', () => {
    let s = newBop(SEED, null);
    const bee = s.schedule.find((q) => q.kind === 'bee')!;
    s = runTo(s, bee.at + 10);
    const low = bopHole(s, bee.hole);
    expect(low.event).toBe('sting');
    expect(bopScore(low.state)).toBe(0);
    expect(holesUp(low.state)[bee.hole]).toBeNull();
    const rich = bopHole({ ...s, score: 5 }, bee.hole);
    expect(bopScore(rich.state)).toBe(3);
  });
  it('an empty bop costs emptyPenalty (floored at 0) and locks that hole for emptyLockMs', () => {
    const s = newBop(SEED, null);
    const r = bopHole(s, 0);
    expect(r.event).toBe('empty');
    expect(bopScore(r.state)).toBe(0);
    expect(r.state.lockedUntil[0]).toBe(s.t + R.emptyLockMs);
    expect(r.state.lockedUntil.slice(1).every((t) => t === 0)).toBe(true);
    expect(bopScore(bopHole({ ...s, score: 4 }, 0).state)).toBe(4 - R.emptyPenalty);
  });
  it('a mole up in a locked hole is still shown, but bopping it does nothing until the lock ends', () => {
    let s = newBop(SEED, null);
    const p = s.schedule.find((q) => q.kind === 'mole' && q.upMs > R.emptyLockMs)!;
    s = runTo(s, p.at - 100);
    expect(holesUp(s)[p.hole]).toBeNull();
    s = bopHole(s, p.hole).state; // empty: locked until p.at + 300
    s = runTo(s, p.at + 50);
    expect(holesUp(s)[p.hole]).toBe('mole');
    const locked = bopHole(s, p.hole);
    expect(locked).toEqual({ state: s, event: 'locked' });
    expect(bopHole(s, (p.hole + 1) % R.holes).event).not.toBe('locked'); // other holes are free
    s = runTo(s, p.at - 100 + R.emptyLockMs);
    expect(holesUp(s)[p.hole]).toBe('mole');
    expect(bopHole(s, p.hole).event).toBe('bop');
  });
  it('ignores holes out of range', () => {
    const s = newBop(SEED, null);
    for (const h of [-1, R.holes, 1.5, NaN]) expect(bopHole(s, h)).toEqual({ state: s, event: 'ignored' });
  });
  it('a mole that is not bopped ducks by itself with a duck event, and cannot be bopped late', () => {
    let s = newBop(SEED, null);
    const p = s.schedule[0]!;
    s = runTo(s, p.at + 10);
    const events = [];
    while (s.t < p.at + p.upMs + 40) { s = stepBop(s, 16); events.push(...s.events); }
    expect(events).toContainEqual({ type: 'duck', hole: p.hole });
    expect(bopHole(s, p.hole).event).toBe('empty');
  });
  it('emits up events with hole and kind', () => {
    let s = newBop(SEED, null);
    const p = s.schedule[0]!;
    const ev = [];
    while (s.t < p.at + 40) { s = stepBop(s, 16); ev.push(...s.events); }
    expect(ev[0]).toEqual({ type: 'up', hole: p.hole, kind: p.kind });
  });
});

describe('bop game flow', () => {
  it('ends at the duration and at an earlier giveUp with gaveUp', () => {
    const full = runTo(newBop(SEED, null), DURATION + 1000);
    expect(full.done).toBe(true);
    expect(full.gaveUp).toBe(false);
    expect(full.t).toBeGreaterThanOrEqual(DURATION);
    const early = runTo(newBop(SEED, 9000), DURATION);
    expect(early.done).toBe(true);
    expect(early.gaveUp).toBe(true);
    expect(early.t).toBeGreaterThanOrEqual(9000);
    expect(early.t).toBeLessThan(9100);
  });
  it('ignores bops and steps after done', () => {
    const s = runTo(newBop(SEED, null), DURATION);
    expect(bopHole(s, 0).event).toBe('ignored');
    expect(stepBop(s, 100).t).toBe(s.t);
  });
  it('clamps a huge dt', () => {
    const s = stepBop(newBop(SEED, null), 1e9);
    expect(s.t).toBeGreaterThan(0);
    expect(s.t).toBeLessThan(1000);
    expect(s.done).toBe(false);
  });
});

describe('bop tiers', () => {
  it.each([1, 2, 3, 77, 4242])('seed %i: bopping each mole 250 ms after it pops reaches tier 2', (seed) => {
    const s = perfectRun(seed, 250);
    expect(gameTier(ID, bopScore(s))).toBe(2);
  });
  it('a player who gets about half the moles reaches tier 1 but not 2', () => {
    let s = newBop(SEED, null);
    const moles = s.schedule.filter((q) => q.kind === 'mole');
    for (const [i, p] of moles.entries()) {
      if (i % 2) continue;
      s = runTo(s, p.at + 250);
      s = bopHole(s, p.hole).state;
    }
    s = runTo(s, DURATION);
    expect(gameTier(ID, bopScore(s))).toBe(1);
  });
  it('a player who bops every mole late and makes an empty bop every third mole still reaches tier 1', () => {
    let s = newBop(SEED, null);
    const moles = s.schedule.filter((q) => q.kind === 'mole');
    for (const [i, p] of moles.entries()) {
      s = runTo(s, p.at + 250);
      s = bopHole(s, p.hole).state;
      if (i % 3 === 0) s = bopHole(s, p.hole).state; // a nervous double tap: empty now
    }
    s = runTo(s, DURATION);
    expect(gameTier(ID, bopScore(s))).toBeGreaterThanOrEqual(1);
  });
  it('doing nothing scores 0 and bopping bees never goes below 0', () => {
    expect(bopScore(runTo(newBop(SEED, null), DURATION))).toBe(0);
  });
});

describe('mash resistance', () => {
  const MASH_SEEDS = Array.from({ length: 30 }, (_, i) => 3 + i * 7919);
  /** Blind mashing: bop holes 0, 1, ..., 5, 0, ... every `every` ms. */
  function mash(seed: number, every: number): BopState {
    let s = newBop(seed, null);
    for (let k = 1; !s.done; k++) {
      s = runTo(s, k * every);
      s = bopHole(s, (k - 1) % R.holes).state;
    }
    return s;
  }
  it.each([8, 10])('cycling holes at %i bops a second stays below tier 1 on every seed', (perSec) => {
    const scores = MASH_SEEDS.map((seed) => bopScore(mash(seed, 1000 / perSec)));
    expect(Math.max(...scores)).toBeLessThan(GAME_TUNING.bop.tiers[0]);
  });
});
