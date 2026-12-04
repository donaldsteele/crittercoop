import { describe, expect, it } from 'vitest';
import { DANCE_RULES as R, GAME_TUNING } from '../../data';
import { gameTier } from './common';
import { danceChart, danceScore, hitLane, newDance, noteY, stepDance } from './dance';
import type { DanceState } from './dance';

const SEEDS = Array.from({ length: 20 }, (_, i) => 500 + i * 7919);
const DURATION = GAME_TUNING.dance.durationMs;
const DANCE_ID = 4;

/** Step in 16 ms frames until time `to` (or the end). */
function runTo(s: DanceState, to: number): DanceState {
  let cur = s;
  while (!cur.done && cur.t < to) cur = stepDance(cur, Math.min(16, to - cur.t));
  return cur;
}
/** A bot that presses each note's lane `offset(i)` ms after its time. */
function bot(seed: number, offset: (i: number) => number): DanceState {
  let s = newDance(seed, null);
  s.notes.forEach((n, i) => {
    s = runTo(s, n.at + offset(i));
    s = hitLane(s, n.lane).state;
  });
  return runTo(s, DURATION);
}

describe('danceChart', () => {
  it('is deterministic, in lanes 0-2, ascending with no shared times, and gaps shrink', () => {
    for (const seed of SEEDS) {
      const a = danceChart(seed);
      expect(a).toEqual(danceChart(seed));
      expect(a[0]!.at).toBe(R.firstAt);
      expect(a.length).toBe(danceChart(1).length);
      a.forEach((n, i) => {
        expect([0, 1, 2]).toContain(n.lane);
        expect(n.at).toBeLessThanOrEqual(DURATION - R.lastBeforeEnd);
        if (i > 0) expect(n.at).toBeGreaterThan(a[i - 1]!.at);
      });
      const gaps = a.slice(1).map((n, i) => n.at - a[i]!.at);
      expect(gaps[0]).toBeGreaterThanOrEqual(R.gapStart - 5);
      expect(gaps[gaps.length - 1]).toBeLessThanOrEqual(R.gapEnd + 25);
      expect(gaps[gaps.length - 1]).toBeGreaterThanOrEqual(R.gapEnd);
    }
  });
  it('different seeds give different lanes', () => {
    expect(danceChart(1).map((n) => n.lane)).not.toEqual(danceChart(2).map((n) => n.lane));
  });
});

describe('hitLane', () => {
  const at = (n: number): DanceState => runTo(newDance(7, null), n);
  it('great within 80 ms, good within 160 ms, nothing otherwise', () => {
    const note = newDance(7, null).notes[0]!;
    let r = hitLane(at(note.at + 80), note.lane);
    expect(r.event).toMatchObject({ type: 'great', lane: note.lane });
    expect(danceScore(r.state)).toBe(R.greatPoints);
    r = hitLane(at(note.at - 120), note.lane);
    expect(r.event?.type).toBe('good');
    expect(danceScore(r.state)).toBe(R.goodPoints);
    r = hitLane(at(note.at - 400), note.lane); // far too early: a stray press
    expect(r.event).toBeNull();
    expect(danceScore(r.state)).toBe(0);
  });
  it('a press in the wrong lane scores nothing and costs nothing', () => {
    const note = newDance(7, null).notes[0]!;
    const r = hitLane(at(note.at), (note.lane + 1) % 3);
    expect(r.event).toBeNull();
    expect(danceScore(r.state)).toBe(0);
    expect(r.state.judged[0]).toBeNull();
  });
  it('a note is judged once', () => {
    const note = newDance(7, null).notes[0]!;
    const once = hitLane(at(note.at), note.lane).state;
    const twice = hitLane(once, note.lane);
    expect(twice.event).toBeNull();
    expect(danceScore(twice.state)).toBe(R.greatPoints);
  });
});

describe('stepDance', () => {
  it('an unjudged note 160 ms late is a miss, once', () => {
    const note = newDance(7, null).notes[0]!;
    const before = runTo(newDance(7, null), note.at + R.goodMs);
    expect(before.judged[0]).toBeNull();
    const after = stepDance(before, 1);
    expect(after.judged[0]).toBe('miss');
    expect(after.events).toEqual([{ type: 'miss', lane: note.lane, index: 0 }]);
    expect(stepDance(after, 16).events).toEqual([]);
    expect(danceScore(after)).toBe(0);
    expect(hitLane(after, note.lane).event).toBeNull(); // too late now
  });
  it('ends at durationMs, and at an earlier giveUp with gaveUp', () => {
    const full = runTo(newDance(3, null), DURATION + 1000);
    expect(full).toMatchObject({ done: true, gaveUp: false });
    expect(full.t).toBeGreaterThanOrEqual(DURATION);
    const early = runTo(newDance(3, 9000), DURATION);
    expect(early).toMatchObject({ done: true, gaveUp: true, endAt: 9000 });
    expect(early.t).toBeGreaterThanOrEqual(9000);
    expect(early.t).toBeLessThan(9100);
  });
  it('ignores input after done and does not advance', () => {
    const done = runTo(newDance(3, 5000), DURATION);
    const lane = done.notes[0]!.lane;
    expect(hitLane(done, lane)).toEqual({ state: done, event: null });
    const again = stepDance(done, 1000);
    expect(again.t).toBe(done.t);
    expect(again.events).toEqual([]);
  });
  it('clamps a huge dt, and a long frame still judges every passed note', () => {
    const s = stepDance(newDance(3, null), 1_000_000);
    expect(s.t).toBeLessThanOrEqual(100);
    expect(s.done).toBe(false);
    const gap = stepDance(runTo(newDance(3, null), 5000), 90);
    gap.notes.forEach((n, i) => {
      if (n.at + R.goodMs < gap.t) expect(gap.judged[i]).toBe('miss');
    });
  });
  it('a pet that gives up mid-chart ends with its score so far', () => {
    let s = newDance(5, 6000);
    const note = s.notes[0]!;
    s = hitLane(runTo(s, note.at), note.lane).state;
    s = runTo(s, DURATION);
    expect(s).toMatchObject({ done: true, gaveUp: true });
    expect(danceScore(s)).toBe(R.greatPoints);
  });
  it('noteY runs from the top at spawn to the hit line at its time', () => {
    const n = { at: 3000, lane: 0 } as const;
    expect(noteY(n, 3000 - R.fallMs)).toBe(0);
    expect(noteY(n, 3000)).toBe(R.hitY);
  });
});

describe('scoring and tiers', () => {
  const max = 3 * danceChart(1).length;
  it('no presses scores 0, tier 0', () => {
    const s = runTo(newDance(11, null), DURATION);
    expect(danceScore(s)).toBe(0);
    expect(gameTier(DANCE_ID, 0)).toBe(0);
  });
  it('the tiers are about 40% and 75% of the best score', () => {
    const [t1, t2] = GAME_TUNING.dance.tiers;
    expect(t1 / max).toBeGreaterThan(0.35);
    expect(t1 / max).toBeLessThan(0.45);
    expect(t2 / max).toBeGreaterThan(0.7);
    expect(t2 / max).toBeLessThan(0.8);
  });
  it('every note great reaches tier 2, on every seed', () => {
    for (const seed of SEEDS.slice(0, 5)) {
      const s = bot(seed, () => 0);
      expect(danceScore(s)).toBe(max);
      expect(gameTier(DANCE_ID, danceScore(s))).toBe(2);
    }
  });
  it('alternating great and good reaches tier 1 but not 2', () => {
    const s = bot(21, (i) => (i % 2 === 0 ? 0 : 120));
    expect(gameTier(DANCE_ID, danceScore(s))).toBe(1);
  });
  it('good on every note stays below tier 1', () => {
    expect(gameTier(DANCE_ID, danceScore(bot(21, () => 120)))).toBe(0);
  });
});
