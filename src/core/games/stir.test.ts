import { describe, expect, it } from 'vitest';
import { KITCHEN_TUNING, STIR_RULES as R } from '../../data';
import { currentStroke, newStir, ringAt, stepStir, stirInput, stirStrokes } from './stir';
import type { Arrow, StirState } from './stir';

const { durationMs: DURATION, tiers: TIERS } = KITCHEN_TUNING.stir;
const SEEDS = Array.from({ length: 30 }, (_, i) => 3 + i * 7919);
const tierOf = (score: number): 0 | 1 | 2 => (score >= TIERS[1] ? 2 : score >= TIERS[0] ? 1 : 0);

function runTo(s: StirState, to: number): StirState {
  let cur = s;
  while (!cur.done && cur.t < to) cur = stepStir(cur, Math.min(16, to - cur.t));
  return cur;
}
/** A scripted player: stroke i is pressed (right arrow) `offset(i)` ms after its time. */
function player(seed: number, offset: (i: number) => number): StirState {
  let s = newStir(seed);
  s.strokes.forEach((n, i) => {
    s = runTo(s, n.at + offset(i));
    s = stirInput(s, n.arrow);
  });
  return runTo(s, DURATION);
}
/** Presses every arrow in rotation, `perSecond` times a second. */
function masher(seed: number, perSecond: number): StirState {
  let s = newStir(seed);
  const gap = 1000 / perSecond;
  for (let k = 0; !s.done; k++) {
    s = runTo(s, (k + 1) * gap);
    s = stirInput(s, (k % 4) as Arrow);
  }
  return s;
}
/** Presses one arrow `perSecond` times a second. */
function spammer(seed: number, arrow: Arrow, perSecond: number): StirState {
  let s = newStir(seed);
  for (let k = 0; !s.done; k++) {
    s = runTo(s, ((k + 1) * 1000) / perSecond);
    s = stirInput(s, arrow);
  }
  return s;
}
/** Great on even strokes, good on odd, one in six missed outright (too late). */
const average = (i: number): number => (i % 6 === 5 ? 450 : i % 2 ? 250 : 60);
/** Great on two strokes in three, good on the third (200 ms late). */
const good = (i: number): number => (i % 3 === 2 ? 200 : 50);
/** Never misses but is loose: 280 ms early, 100 ms late, 100 ms early, 280 ms late, and round again. */
const relaxed = (i: number): number => [-280, 100, -100, 280][i % 4]!;

describe('stirStrokes', () => {
  it('are the same for the same seed, differ between seeds, and use arrows 0-3', () => {
    expect(stirStrokes(5)).toEqual(stirStrokes(5));
    expect(stirStrokes(5).map((n) => n.arrow)).not.toEqual(stirStrokes(6).map((n) => n.arrow));
    for (const n of stirStrokes(5)) expect([0, 1, 2, 3]).toContain(n.arrow);
  });
  it('ascend, start at firstAt, end before the round does, and quicken; the count never depends on the seed', () => {
    const a = stirStrokes(9);
    expect(a[0]!.at).toBe(R.firstAt);
    expect(a.length).toBe(stirStrokes(10).length);
    expect(a.length).toBe(19);
    expect(a[a.length - 1]!.at).toBeLessThanOrEqual(DURATION - R.lastBeforeEnd);
    const gaps = a.slice(1).map((n, i) => n.at - a[i]!.at);
    expect(gaps[0]).toBeGreaterThan(gaps[gaps.length - 1]!);
    expect(gaps.every((g) => g > 0)).toBe(true);
  });
});

describe('stirInput', () => {
  const at = (n: number): StirState => runTo(newStir(7), n);
  const first = newStir(7).strokes[0]!;
  const other = ((first.arrow + 1) % 4) as Arrow;
  it('the right arrow is great within greatMs, good within goodMs', () => {
    let r = stirInput(at(first.at + R.greatMs), first.arrow);
    expect(r.events).toEqual([{ type: 'great', index: 0 }]);
    expect(r.score).toBe(R.greatPoints);
    r = stirInput(at(first.at - R.goodMs + 5), first.arrow);
    expect(r.events[0]!.type).toBe('good');
    expect(r.score).toBe(R.goodPoints);
    expect(currentStroke(r)).toBe(1);
  });
  it('an early press within reach uses the stroke up as a miss', () => {
    const r = stirInput(at(first.at - R.reachMs + 5), first.arrow);
    expect(r.events).toEqual([{ type: 'miss', index: 0 }]);
    expect(r.score).toBe(0);
    expect(r.judged[0]).toBe('miss');
  });
  it('a wrong arrow, or a press with no stroke in reach, scores nothing and locks every arrow', () => {
    for (const [time, arrow] of [[first.at, other], [first.at - R.reachMs - 50, first.arrow]] as const) {
      const r = stirInput(at(time), arrow);
      expect(r.events).toEqual([]);
      expect(r.score).toBe(0);
      expect(r.judged[0]).toBeNull();
      expect(r.lockedUntil).toBe(r.t + R.strayLockMs);
    }
  });
  it('presses while locked are ignored and do not extend the lock; the stroke is still there afterwards', () => {
    let s = stirInput(at(first.at - 100), other);
    const until = s.lockedUntil;
    s = runTo(s, s.t + 100);
    const again = stirInput(s, first.arrow);
    expect(again.events).toEqual([]);
    expect(again.lockedUntil).toBe(until);
    expect(again.judged[0]).toBeNull();
  });
  it('a stroke left alone is a miss once goodMs have passed, reported by stepStir', () => {
    let s = at(first.at + R.goodMs - 5);
    expect(s.judged[0]).toBeNull();
    s = stepStir(s, 16);
    expect(s.judged[0]).toBe('miss');
    expect(s.events).toEqual([{ type: 'miss', index: 0 }]);
    expect(stirInput(s, first.arrow).judged[1]).toBeNull(); // too early for the next one: a stray
  });
  it('ringAt closes in from 1 to 0 over ringMs', () => {
    expect(ringAt(at(first.at - R.ringMs), 0)).toBeCloseTo(1, 1);
    expect(ringAt(at(first.at), 0)).toBeCloseTo(0, 1);
  });
});

describe('stepStir', () => {
  it('is done at durationMs and not before', () => {
    expect(runTo(newStir(1), DURATION - 20).done).toBe(false);
    expect(runTo(newStir(1), DURATION).done).toBe(true);
  });
  it('NaN or negative dt changes nothing', () => {
    const s = runTo(newStir(1), 3000);
    for (const dt of [NaN, -5]) expect(stepStir(s, dt)).toEqual({ ...s, events: [] });
  });
  it('after done, nothing moves and presses do nothing', () => {
    const s = runTo(newStir(1), DURATION);
    expect(stepStir(s, 100).t).toBe(s.t);
    expect(stirInput(s, s.strokes[0]!.arrow).score).toBe(s.score);
  });
});

describe('tiers', () => {
  it('a perfect player (all great) reaches tier 2 on every seed', () => {
    for (const seed of SEEDS) expect(tierOf(player(seed, () => 0).score)).toBe(2);
  });
  it('a good player (great on two strokes in three, good on the rest) reaches tier 2 on every seed', () => {
    for (const seed of SEEDS) expect(tierOf(player(seed, good).score)).toBe(2);
  });
  it('a relaxed player (up to 280 ms off, never missing) reaches tier 1 on every seed', () => {
    for (const seed of SEEDS) expect(tierOf(player(seed, relaxed).score)).toBe(1);
  });
  it('an average player reaches tier 1 with room to spare, but not tier 2', () => {
    for (const seed of SEEDS) {
      const score = player(seed, average).score;
      expect(tierOf(score)).toBe(1);
      expect(score - TIERS[0]).toBeGreaterThanOrEqual(2);
      expect(TIERS[1] - score).toBeGreaterThanOrEqual(2);
    }
  });
  it('mashing every arrow in rotation at 3-15 presses a second stays below tier 1 by 2 or more', () => {
    for (const rate of [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]) {
      for (const seed of SEEDS) expect(masher(seed, rate).score, `${rate}/s seed ${seed}`).toBeLessThanOrEqual(TIERS[0] - 2);
    }
  });
  it('spamming a single arrow at 3-15 presses a second stays below tier 1 by 2 or more', () => {
    for (const arrow of [0, 1, 2, 3] as const) {
      for (const rate of [3, 6, 9, 12, 15]) {
        for (const seed of SEEDS) expect(spammer(seed, arrow, rate).score, `${arrow} ${rate}/s seed ${seed}`).toBeLessThanOrEqual(TIERS[0] - 2);
      }
    }
  });
});
