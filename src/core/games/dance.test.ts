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
  it('a press 160-350 ms from the nearest note in its lane consumes it as a miss', () => {
    const note = newDance(7, null).notes[0]!;
    for (const off of [-R.reachMs, -200, -R.goodMs - 1]) {
      const r = hitLane(at(note.at + off), note.lane);
      expect(r.event).toEqual({ type: 'miss', lane: note.lane, index: 0 });
      expect(r.state.judged[0]).toBe('miss');
      expect(danceScore(r.state)).toBe(0);
      expect(hitLane(runTo(r.state, note.at), note.lane).event).toBeNull(); // the note is gone
    }
  });
  it('a press with no note within 350 ms in its lane is a stray: no score, no note judged', () => {
    const note = newDance(7, null).notes[0]!;
    const far = hitLane(at(note.at - R.reachMs - 20), note.lane);
    expect(far.event).toBeNull();
    expect(far.state.judged.every((j) => j === null)).toBe(true);
    const wrong = hitLane(at(note.at), (note.lane + 1) % 3);
    expect(wrong.event).toBeNull();
    expect(danceScore(wrong.state)).toBe(0);
    expect(wrong.state.judged[0]).toBeNull();
  });
  it('a stray locks every lane for strayLockMs; presses while locked are ignored and do not extend it', () => {
    const note = newDance(7, null).notes[0]!;
    const s = at(note.at - 100);
    const stray = hitLane(s, (note.lane + 1) % 3).state;
    expect(stray.lockedUntil).toBe(s.t + R.strayLockMs);
    const locked = hitLane(runTo(stray, note.at), note.lane);
    expect(locked).toEqual({ state: runTo(stray, note.at), event: null });
    // Pressed on time but locked: the note is left and later missed.
    const later = runTo(stray, s.t + R.strayLockMs);
    expect(later.judged[0]).toBe('miss');
    expect(locked.state.lockedUntil).toBe(stray.lockedUntil);
    // Once the lock ends, presses count again.
    const next = newDance(7, null).notes[1]!;
    expect(hitLane(runTo(stray, next.at), next.lane).event?.type).toBe('great');
  });
  it('presses right on the notes never lock', () => {
    let s = newDance(7, null);
    for (const n of s.notes.slice(0, 5)) {
      s = hitLane(runTo(s, n.at), n.lane).state;
      expect(s.lockedUntil).toBe(0);
    }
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

describe('mash resistance', () => {
  const MASH_SEEDS = Array.from({ length: 30 }, (_, i) => 3 + i * 7919);
  /** Blind mashing: press lanes 0, 1, 2, 0, ... every `every` ms. */
  function mash(seed: number, every: number): DanceState {
    let s = newDance(seed, null);
    for (let k = 1; !s.done; k++) {
      s = runTo(s, k * every);
      s = hitLane(s, (k - 1) % 3).state;
    }
    return s;
  }
  // 8 and 10 a second are the brief's patterns; 4-7 and 12 guard the every-lane stray lock (a per-lane lock let 6/s through).
  it.each([4, 5, 6, 7, 8, 10, 12])('cycling lanes at %i presses a second stays below tier 1 on every seed', (perSec) => {
    const scores = MASH_SEEDS.map((seed) => danceScore(mash(seed, 1000 / perSec)));
    expect(Math.max(...scores)).toBeLessThan(GAME_TUNING.dance.tiers[0]);
  });
});

describe('late presses', () => {
  /** The first pair of consecutive notes in the ~450 ms-gap end of the chart where `same` says whether they share a lane. */
  function latePair(same: boolean): { seed: number; i: number } {
    for (const seed of SEEDS) {
      const notes = danceChart(seed);
      for (let i = notes.length - 2; notes[i + 1]!.at - notes[i]!.at < 500; i--) {
        if ((notes[i]!.lane === notes[i + 1]!.lane) === same) return { seed, i };
      }
    }
    throw new Error('no pair');
  }
  /** An honest player: every note great, except note `late` pressed at +lateBy. */
  function honest(seed: number, late: number, lateBy: number): DanceState {
    let s = newDance(seed, null);
    s.notes.forEach((n, i) => {
      s = runTo(s, n.at + (i === late ? lateBy : 0));
      s = hitLane(s, n.lane).state;
    });
    return runTo(s, DURATION);
  }
  it.each([true, false])('next note in the same lane: %s. A press 200 ms late loses only that note', (same) => {
    const { seed, i } = latePair(same);
    const notes = danceChart(seed);
    expect(notes[i + 1]!.at - notes[i]!.at).toBeLessThan(500); // the fast end of the chart
    const s = honest(seed, i, 200);
    expect(s.judged[i]).toBe('miss');
    expect(s.judged[i + 1]).toBe('great');
    expect(s.judged.filter((j) => j !== 'great')).toEqual(['miss']);
    expect(danceScore(s)).toBe(R.greatPoints * (notes.length - 1));
  });
  it('a press within reachMs after a note in its lane was missed is ignored: no lock, nothing consumed', () => {
    const { seed, i } = latePair(true);
    const [n, nx] = [danceChart(seed)[i]!, danceChart(seed)[i + 1]!];
    const before = runTo(newDance(seed, null), n.at + R.goodMs + 1);
    expect(before.judged[i]).toBe('miss');
    // Up to where the next note in the lane comes into its good window (then the press is an honest hit on it).
    for (const by of [R.goodMs + 1, 250, Math.min(R.reachMs, nx.at - n.at - R.goodMs - 1)]) {
      const s = runTo(before, n.at + by);
      expect(hitLane(s, n.lane)).toEqual({ state: s, event: null });
    }
    // A press in the next note's good window still counts for it.
    const onNext = runTo(before, nx.at - R.goodMs + 10);
    expect(hitLane(onNext, n.lane).event).toMatchObject({ type: 'good', index: i + 1 });
    // Past reachMs with no note near it is an ordinary stray again, and locks.
    const lone = runTo(newDance(seed, null), n.at + R.reachMs + 16);
    const far = { ...lone, notes: lone.notes.slice(0, i + 1), judged: lone.judged.slice(0, i + 1) };
    expect(hitLane(far, n.lane).state.lockedUntil).toBe(far.t + R.strayLockMs);
  });
  it('a late press never consumes the next note as a miss', () => {
    for (const seed of SEEDS) {
      const notes = danceChart(seed);
      notes.forEach((n, i) => {
        const nx = notes[i + 1];
        if (!nx || nx.lane !== n.lane) return;
        const s = runTo(newDance(seed, null), n.at + R.goodMs + 40);
        expect(hitLane(s, n.lane).state.judged[i + 1]).toBeNull();
      });
    }
  });
});
