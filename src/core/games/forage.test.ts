import { describe, expect, it } from 'vitest';
import { FORAGE_RULES as R, KITCHEN_TUNING } from '../../data';
import { forageInput, forageSchedule, newForage, stepForage } from './forage';
import type { ForageState, Peek } from './forage';

const { durationMs: DURATION, tiers: TIERS } = KITCHEN_TUNING.forage;
const SEED = 99;
const SEEDS = Array.from({ length: 30 }, (_, i) => 3 + i * 7919);
const FRAME = 16;

function runTo(s: ForageState, to: number): ForageState {
  let cur = s;
  while (!cur.done && cur.t < to) cur = stepForage(cur, Math.min(FRAME, to - cur.t));
  return cur;
}
const isGood = (p: Peek): boolean => p.kind !== 'thorn';
/**
 * A scripted player. `pick(i)` says whether to go for peek i, `delay(i)` is the reaction time in ms, `thorn(i)` taps a
 * thorn peek (a mistake) instead of leaving it alone.
 */
function play(
  seed: number,
  delay: (i: number) => number,
  pick: (i: number) => boolean,
  thorn: (i: number) => boolean = () => false,
): ForageState {
  let s = newForage(seed);
  const todo = s.schedule
    .map((p, i) => ({ p, i, at: p.at + delay(i) }))
    .filter(({ p, i }) => (isGood(p) ? pick(i) : thorn(i)))
    .sort((a, b) => a.at - b.at);
  for (const { p, at } of todo) {
    s = runTo(s, at);
    s = forageInput(s, p.cell);
  }
  return runTo(s, DURATION);
}
/** Quick and sure: taps every mushroom and beetle 200 ms after it peeks out, never a thorn. */
const PERFECT = (seed: number): ForageState => play(seed, () => 200, () => true);
/** Catches about two in three, 350-650 ms after they peek out, and walks into a thorn one time in four. */
const AVERAGE = (seed: number): ForageState => play(seed, (i) => 350 + (i % 4) * 100, (i) => i % 3 !== 0, (i) => i % 4 === 0);
/** As AVERAGE, but twice as slow to react: 700-1300 ms after a peek. */
const RELAXED = (seed: number): ForageState => play(seed, (i) => 700 + (i % 4) * 200, (i) => i % 3 !== 0, (i) => i % 4 === 0);

describe('forage schedule', () => {
  it('is the same for the same seed and differs between seeds', () => {
    expect(forageSchedule(SEED)).toEqual(forageSchedule(SEED));
    expect(forageSchedule(SEED)).not.toEqual(forageSchedule(SEED + 1));
  });
  it('runs in order inside the round, on real tufts, and ends before the round does', () => {
    const sch = forageSchedule(SEED);
    expect(sch.length).toBeGreaterThan(30);
    for (const [i, p] of sch.entries()) {
      expect(p.cell).toBeGreaterThanOrEqual(0);
      expect(p.cell).toBeLessThan(R.tufts);
      if (i > 0) expect(p.at).toBeGreaterThanOrEqual(sch[i - 1]!.at);
      expect(p.at + p.ms).toBeLessThanOrEqual(DURATION);
    }
  });
  it('never has two peeks on a tuft at once, and mixes all three kinds', () => {
    const sch = forageSchedule(SEED);
    for (const [i, p] of sch.entries()) {
      for (const q of sch.slice(i + 1)) {
        if (q.cell === p.cell) expect(q.at).toBeGreaterThanOrEqual(p.at + p.ms);
      }
    }
    expect(new Set(sch.map((p) => p.kind))).toEqual(new Set(['mushroom', 'beetle', 'thorn']));
  });
  it('gives a beetle a shorter window than a mushroom, and both shrink across the round', () => {
    const sch = forageSchedule(SEED);
    const early = (k: Peek['kind']): Peek => sch.find((p) => p.kind === k)!;
    expect(early('beetle').ms).toBeLessThan(early('mushroom').ms);
    const late = [...sch].reverse().find((p) => p.kind === 'mushroom')!;
    expect(late.ms).toBeLessThan(early('mushroom').ms);
  });
});

describe('stepForage', () => {
  it('announces each peek and when it hides again', () => {
    let s = newForage(SEED);
    const seen: string[] = [];
    while (s.t < 4000) {
      s = stepForage(s, FRAME);
      for (const e of s.events) seen.push(e.type);
    }
    expect(seen).toContain('peek');
    expect(seen).toContain('hide');
  });
  it('tuftsNow shows what is up where', () => {
    let s = newForage(SEED);
    s = runTo(s, s.schedule[0]!.at + 50);
    const first = s.schedule[0]!;
    expect(s.up[first.cell]).toBe(first.kind);
  });
});

describe('forageInput', () => {
  const peeking = (kind: Peek['kind']): { s: ForageState; p: Peek } => {
    const s0 = newForage(SEED);
    const p = s0.schedule.find((x) => x.kind === kind)!;
    return { s: runTo(s0, p.at + 50), p };
  };
  it('a mushroom scores mushroomPoints and goes; a beetle scores beetlePoints', () => {
    const m = peeking('mushroom');
    const r = forageInput(m.s, m.p.cell);
    expect(r.score).toBe(m.s.score + R.mushroomPoints);
    expect(r.events).toEqual([{ type: 'hit', kind: 'mushroom', cell: m.p.cell }]);
    expect(r.up[m.p.cell]).toBeNull();
    expect(forageInput(r, m.p.cell).score).toBeLessThan(r.score); // already gone: an empty tuft now
    const b = peeking('beetle');
    expect(forageInput(b.s, b.p.cell).score).toBe(b.s.score + R.beetlePoints);
  });
  it('a thorn costs thornPenalty (floored at 0) and locks the tuft', () => {
    const { s, p } = peeking('thorn');
    const r = forageInput({ ...s, score: 5 }, p.cell);
    expect(r.score).toBe(5 - R.thornPenalty);
    expect(r.events[0]).toMatchObject({ type: 'thorn', cell: p.cell });
    expect(forageInput({ ...s, score: 0 }, p.cell).score).toBe(0);
    expect(r.lockedUntil[p.cell]).toBe(s.t + R.lockMs);
  });
  it('an empty tuft costs missPenalty and locks it; a locked tuft ignores taps', () => {
    const s = newForage(SEED);
    const r = forageInput({ ...s, score: 3 }, 4);
    expect(r.score).toBe(3 - R.missPenalty);
    expect(r.events).toEqual([{ type: 'miss', cell: 4 }]);
    expect(forageInput(r, 4)).toBe(r);
    expect(forageInput({ ...runTo(r, R.lockMs + 20), score: 3 }, 4).score).toBe(2);
  });
  it('a bad index or a finished game changes nothing', () => {
    const s = newForage(SEED);
    expect(forageInput(s, -1)).toBe(s);
    expect(forageInput(s, R.tufts)).toBe(s);
    expect(forageInput(s, 1.5)).toBe(s);
    const end = runTo(s, DURATION);
    expect(forageInput(end, 0)).toBe(end);
  });
});

describe('forage game flow', () => {
  it('is done at durationMs, and not before', () => {
    const almost = runTo(newForage(SEED), DURATION - 50);
    expect(almost.done).toBe(false);
    const end = runTo(almost, DURATION);
    expect(end.done).toBe(true);
    expect(end.t).toBeGreaterThanOrEqual(DURATION);
    expect(stepForage(end, 100).t).toBe(end.t);
  });
  it.each([NaN, -5])('a dt of %s changes nothing', (dt) => {
    const s = newForage(SEED);
    expect(stepForage(s, dt)).toEqual({ ...s, events: [] });
  });
  it('clamps a huge dt', () => {
    const s = stepForage(newForage(SEED), 1e9);
    expect(s.t).toBeGreaterThan(0);
    expect(s.t).toBeLessThan(1000);
  });
  it('is deterministic: the same seed and the same taps give the same score', () => {
    expect(AVERAGE(SEED).score).toBe(AVERAGE(SEED).score);
  });
});

describe('forage tiers', () => {
  it.each(SEEDS)('seed %i: a perfect player reaches tier 2', (seed) => {
    expect(PERFECT(seed).score).toBeGreaterThanOrEqual(TIERS[1]);
  });
  it.each(SEEDS)('seed %i: an average player reaches tier 1 with a margin of 2, but not tier 2', (seed) => {
    const score = AVERAGE(seed).score;
    expect(score).toBeGreaterThanOrEqual(TIERS[0] + 2);
    expect(score).toBeLessThan(TIERS[1]);
  });
  it.each(SEEDS)('seed %i: a relaxed player (as average, but 700-1300 ms to react) reaches tier 1 with a margin of 2', (seed) => {
    expect(RELAXED(seed).score).toBeGreaterThanOrEqual(TIERS[0] + 2);
  });
  it('doing nothing scores 0', () => {
    expect(runTo(newForage(SEED), DURATION).score).toBe(0);
  });
});

describe('mash resistance', () => {
  /** Blind mashing: taps tufts 0, 1, ..., 8, 0, ... every `every` ms. */
  function mash(seed: number, every: number): ForageState {
    let s = newForage(seed);
    for (let k = 1; !s.done; k++) {
      s = runTo(s, k * every);
      s = forageInput(s, (k - 1) % R.tufts);
    }
    return s;
  }
  it.each([3, 4, 5, 6, 8, 10, 12, 15])('cycling tufts at %i taps a second stays at least 2 below tier 1 on 30 seeds', (perSec) => {
    const scores = SEEDS.map((seed) => mash(seed, 1000 / perSec).score);
    expect(Math.max(...scores)).toBeLessThanOrEqual(TIERS[0] - 2);
  });
});
