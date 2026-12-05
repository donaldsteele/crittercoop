import { describe, expect, it } from 'vitest';
import { BERRY_RULES as R, KITCHEN_TUNING } from '../../data';
import { berryPatchInput, berryPatchSchedule, newBerryPatch, stepBerryPatch } from './berryPatch';
import type { BerryPatchState } from './berryPatch';

const { durationMs: DURATION, tiers: TIERS } = KITCHEN_TUNING['berry-patch'];
const SEED = 99;
const SEEDS = Array.from({ length: 30 }, (_, i) => 3 + i * 7919);

function runTo(s: BerryPatchState, to: number): BerryPatchState {
  let cur = s;
  while (!cur.done && cur.t < to) cur = stepBerryPatch(cur, Math.min(16, to - cur.t));
  return cur;
}
/** Taps `pick(i)` berries `delay` ms after they ripen; `extra(i)` extra taps on an empty bush follow each. */
function play(seed: number, delay: number, pick: (i: number) => boolean, extra: (i: number) => boolean = () => false): BerryPatchState {
  let s = newBerryPatch(seed);
  for (const [i, b] of s.schedule.entries()) {
    if (!pick(i)) continue;
    s = runTo(s, b.at + R.growMs + delay);
    s = berryPatchInput(s, b.bush);
    if (extra(i)) s = berryPatchInput(s, (b.bush + 1) % R.bushes);
  }
  return runTo(s, DURATION);
}

describe('berry patch schedule', () => {
  it('is the same for the same seed and differs between seeds', () => {
    expect(berryPatchSchedule(SEED)).toEqual(berryPatchSchedule(SEED));
    expect(berryPatchSchedule(SEED)).not.toEqual(berryPatchSchedule(SEED + 1));
  });
  it.each([1, 2, 3, 77, 4242])('seed %i: one berry at a time, never the same bush twice running, ends in time', (seed) => {
    const sch = berryPatchSchedule(seed);
    expect(sch.length).toBeGreaterThan(11);
    expect(sch.length).toBeLessThan(17);
    for (const [i, b] of sch.entries()) {
      expect(b.bush).toBeGreaterThanOrEqual(0);
      expect(b.bush).toBeLessThan(R.bushes);
      expect(b.at + R.growMs + b.ripeMs).toBeLessThanOrEqual(DURATION);
      if (i > 0) {
        const prev = sch[i - 1]!;
        expect(b.at).toBeGreaterThanOrEqual(prev.at + R.growMs + prev.ripeMs);
        expect(b.bush).not.toBe(prev.bush);
      }
    }
  });
  it('shrinks the ripe window from about 2400 to 1600, never below 1.5 s', () => {
    const sch = berryPatchSchedule(SEED);
    expect(sch[0]!.ripeMs).toBeGreaterThan(2300);
    expect(sch.at(-1)!.ripeMs).toBeLessThan(1750);
    for (const b of sch) expect(b.ripeMs).toBeGreaterThanOrEqual(1500);
  });
});

describe('berryPatchInput', () => {
  it('scores a ripe berry and clears it; tapping the empty bush after costs a point', () => {
    let s = newBerryPatch(SEED);
    const b = s.schedule[0]!;
    s = runTo(s, b.at + R.growMs + 50);
    const r = berryPatchInput(s, b.bush);
    expect(r.score).toBe(1);
    expect(r.events).toEqual([{ type: 'pick', bush: b.bush }]);
    expect(berryPatchInput(r, b.bush).score).toBe(0); // the bush is empty now
  });
  it('an unripe berry costs a point (floored at 0), locks the bush, and the berry stays', () => {
    let s = newBerryPatch(SEED);
    const b = s.schedule[0]!;
    s = runTo(s, b.at + 100);
    expect(s.fate[0]).toBe('grow');
    const r = berryPatchInput(s, b.bush);
    expect(r.score).toBe(0);
    expect(r.events).toEqual([{ type: 'miss', bush: b.bush }]);
    expect(r.lockedUntil[b.bush]).toBe(s.t + R.lockMs);
    expect(berryPatchInput({ ...s, score: 4 }, b.bush).score).toBe(4 - R.missPenalty);
    // Locked: a tap when the berry ripens does nothing.
    const later = runTo(r, b.at + R.growMs + 20);
    expect(later.fate[0]).toBe('ripe');
    expect(berryPatchInput(later, b.bush)).toBe(later);
    // After the lock the berry (ripe for ripeMs) can still be picked if time is left.
    const free = runTo(later, r.t + R.lockMs);
    expect(free.fate[0]).toBe('ripe');
    expect(berryPatchInput(free, b.bush).score).toBe(1);
  });
  it('an empty bush costs a point and locks only that bush', () => {
    const s = newBerryPatch(SEED);
    const r = berryPatchInput({ ...s, score: 3 }, 2);
    expect(r.score).toBe(3 - R.missPenalty);
    expect(r.lockedUntil[2]).toBe(R.lockMs);
    expect(r.lockedUntil.filter((t) => t > 0)).toHaveLength(1);
    expect(berryPatchInput(r, 2)).toBe(r);
  });
  it('ignores bushes out of range', () => {
    const s = newBerryPatch(SEED);
    for (const b of [-1, R.bushes, 1.5, NaN]) expect(berryPatchInput(s, b)).toBe(s);
  });
  it('emits grow, ripe and gone events in order for an unpicked berry', () => {
    let s = newBerryPatch(SEED);
    const b = s.schedule[0]!;
    const ev: string[] = [];
    while (s.t < b.at + R.growMs + b.ripeMs + 40) { s = stepBerryPatch(s, 16); ev.push(...s.events.map((e) => `${e.type}${e.bush}`)); }
    expect(ev.slice(0, 3)).toEqual([`grow${b.bush}`, `ripe${b.bush}`, `gone${b.bush}`]);
  });
});

describe('berry patch game flow', () => {
  it('is done at durationMs, and not before', () => {
    const almost = runTo(newBerryPatch(SEED), DURATION - 50);
    expect(almost.done).toBe(false);
    const end = runTo(almost, DURATION);
    expect(end.done).toBe(true);
    expect(end.t).toBeGreaterThanOrEqual(DURATION);
  });
  it('ignores taps and steps after done', () => {
    const s = runTo(newBerryPatch(SEED), DURATION);
    expect(berryPatchInput(s, 0)).toBe(s);
    expect(stepBerryPatch(s, 100).t).toBe(s.t);
  });
  it.each([NaN, -5])('a dt of %s changes nothing', (dt) => {
    const s = newBerryPatch(SEED);
    expect(stepBerryPatch(s, dt)).toEqual({ ...s, events: [] });
  });
  it('clamps a huge dt', () => {
    const s = stepBerryPatch(newBerryPatch(SEED), 1e9);
    expect(s.t).toBeGreaterThan(0);
    expect(s.t).toBeLessThan(1000);
    expect(s.done).toBe(false);
  });
});

describe('berry patch tiers', () => {
  it.each([1, 2, 3, 77, 4242, ...SEEDS.slice(0, 5)])('seed %i: tapping every berry 250 ms after it ripens reaches tier 2', (seed) => {
    expect(play(seed, 250, () => true).score).toBeGreaterThanOrEqual(TIERS[1]);
  });
  it.each(SEEDS.slice(0, 10))('seed %i: an average player (60% of berries, a stray tap on every fourth) reaches tier 1 but not 2', (seed) => {
    const score = play(seed, 350, (i) => i % 5 !== 1 && i % 5 !== 3, (i) => i % 4 === 0).score;
    expect(score).toBeGreaterThanOrEqual(TIERS[0]);
    expect(score).toBeLessThan(TIERS[1]);
  });
  it.each(SEEDS.slice(0, 10))('seed %i: a relaxed player (3 berries in 4, 1.2 s after they ripen, a stray tap on every fourth) reaches tier 1', (seed) => {
    expect(play(seed, 1200, (i) => i % 4 !== 3, (i) => i % 4 === 0).score).toBeGreaterThanOrEqual(TIERS[0]);
  });
  it('doing nothing scores 0', () => {
    expect(runTo(newBerryPatch(SEED), DURATION).score).toBe(0);
  });
});

describe('mash resistance', () => {
  /** Blind mashing: taps bushes 0, 1, ..., 5, 0, ... every `every` ms. */
  function mash(seed: number, every: number): BerryPatchState {
    let s = newBerryPatch(seed);
    for (let k = 1; !s.done; k++) {
      s = runTo(s, k * every);
      s = berryPatchInput(s, (k - 1) % R.bushes);
    }
    return s;
  }
  it.each([3, 4, 5, 6, 8, 10, 12, 15])('cycling bushes at %i taps a second stays below tier 1 on 30 seeds', (perSec) => {
    const scores = SEEDS.map((seed) => mash(seed, 1000 / perSec).score);
    expect(Math.max(...scores)).toBeLessThan(TIERS[0]);
  });
});
