import { describe, expect, it } from 'vitest';
import { GAME_TUNING, SNACK_FACES, VISITORS_RULES as R } from '../../data';
import { gameTier } from './common';
import { newVisitors, pickVisitor, stepVisitors, visitorAt, visitorsScore } from './visitors';
import type { VisitorsState } from './visitors';

const DURATION = GAME_TUNING.visitors.durationMs;
const ID = 5;
const SEEDS = Array.from({ length: 20 }, (_, i) => 31 + i * 7919);

/** Step in 16 ms frames until time `to` (or the end). */
function runTo(s: VisitorsState, to: number): VisitorsState {
  let cur = s;
  while (!cur.done && cur.t < to) cur = stepVisitors(cur, Math.min(16, to - cur.t));
  return cur;
}
/** The first frame at which a visitor is present. */
const toVisitor = (s: VisitorsState): VisitorsState => {
  let cur = s;
  while (!cur.done && !cur.visitor) cur = stepVisitors(cur, 16);
  return cur;
};
const wrongChoice = (s: VisitorsState): number => s.visitor!.choices.findIndex((c) => c !== s.visitor!.wanted);
const rightChoice = (s: VisitorsState): number => s.visitor!.choices.indexOf(s.visitor!.wanted);

/** A bot that waits `react` ms after each arrival, then picks the right snack. */
function bot(seed: number, react: number): VisitorsState {
  let s = newVisitors(seed, null);
  while (!s.done) {
    s = toVisitor(s);
    if (s.done) break;
    s = runTo(s, s.visitor!.arrivedAt + react);
    if (s.visitor) s = pickVisitor(s, rightChoice(s)).state;
  }
  return s;
}

describe('visitorAt', () => {
  it('is deterministic: the wanted snack plus two distinct others, shuffled', () => {
    const seenPositions = new Set<number>();
    for (const seed of SEEDS) {
      for (let i = 0; i < 12; i++) {
        const v = visitorAt(seed, i);
        expect(v).toEqual(visitorAt(seed, i));
        expect(v.choices).toHaveLength(R.choices);
        expect(new Set(v.choices).size).toBe(R.choices);
        expect(v.choices).toContain(v.wanted);
        for (const c of v.choices) expect(c >= 0 && c < SNACK_FACES.length).toBe(true);
        seenPositions.add(v.choices.indexOf(v.wanted));
      }
    }
    expect([...seenPositions].sort()).toEqual([0, 1, 2]);
  });
  it('differs by seed and by index', () => {
    const a = Array.from({ length: 10 }, (_, i) => visitorAt(1, i).wanted);
    expect(a).not.toEqual(Array.from({ length: 10 }, (_, i) => visitorAt(2, i).wanted));
    expect(new Set(a).size).toBeGreaterThan(1);
  });
});

describe('stepVisitors', () => {
  it('the first visitor arrives after the gap, with the full patience', () => {
    let s = newVisitors(7, null);
    expect(s.visitor).toBeNull();
    s = runTo(s, R.gapMs - 16);
    expect(s.visitor).toBeNull();
    s = runTo(s, R.gapMs + 16);
    expect(s.visitor!.index).toBe(0);
    expect(s.visitor!.patience).toBeGreaterThan(R.patienceStart - 100);
    expect(s.visitor!.patience).toBeLessThanOrEqual(R.patienceStart);
  });
  it('patience shrinks from patienceStart towards patienceEnd', () => {
    const end = newVisitors(9, null);
    const last = runTo({ ...end, t: DURATION - 1000, nextAt: DURATION - 1000 }, DURATION - 900);
    expect(last.visitor!.patience).toBeLessThan(R.patienceStart - 1500);
    expect(last.visitor!.patience).toBeGreaterThanOrEqual(R.patienceEnd);
  });
  it('a visitor who waits out the patience times out and leaves, then the next comes after the gap', () => {
    let s = toVisitor(newVisitors(7, null));
    const first = s.visitor!;
    const events: string[] = [];
    while (s.visitor === first || s.visitor === null) {
      s = stepVisitors(s, 16);
      events.push(...s.events.map((e) => e.type));
      if (s.visitor && s.visitor !== first) break;
    }
    expect(events).toContain('timeout');
    expect(events).toContain('arrive');
    expect(visitorsScore(s)).toBe(0);
    expect(s.visitor!.index).toBe(1);
    expect(s.visitor!.arrivedAt - (first.arrivedAt + first.patience)).toBeGreaterThanOrEqual(R.gapMs);
    expect(s.visitor!.arrivedAt - (first.arrivedAt + first.patience)).toBeLessThan(R.gapMs + 32);
  });
  it('clamps a huge dt (one frame cannot skip several visitors)', () => {
    const s = stepVisitors(newVisitors(7, null), 1e9);
    expect(s.t).toBeLessThan(1000);
    expect(s.done).toBe(false);
    expect(stepVisitors(newVisitors(7, null), NaN).t).toBe(0);
  });
  it('ends at the duration, and at an earlier giveUp with gaveUp', () => {
    const a = runTo(newVisitors(3, null), DURATION + 500);
    expect(a).toMatchObject({ done: true, gaveUp: false });
    const b = runTo(newVisitors(3, 9000), DURATION);
    expect(b).toMatchObject({ done: true, gaveUp: true, endAt: 9000 });
    expect(b.t).toBeGreaterThanOrEqual(9000);
    expect(b.t).toBeLessThan(9100);
  });
  it('does nothing after done', () => {
    const d = runTo(newVisitors(3, 1000), DURATION);
    const again = stepVisitors(d, 500);
    expect(again.t).toBe(d.t);
    expect(again.events).toEqual([]);
  });
});

describe('pickVisitor', () => {
  it('the right snack scores 3 when quick (from quickFromMs to half the patience), 2 when slower', () => {
    let s = toVisitor(newVisitors(5, null));
    s = runTo(s, s.visitor!.arrivedAt + R.quickFromMs);
    let r = pickVisitor(s, rightChoice(s));
    expect(r.event).toBe('yum');
    expect(visitorsScore(r.state)).toBe(R.rightPoints + R.quickBonus);
    expect(r.state.served).toBe(1);
    expect(r.state.visitor).toBeNull();
    s = toVisitor(newVisitors(5, null));
    s = runTo(s, s.visitor!.arrivedAt + s.visitor!.patience / 2 + 50);
    r = pickVisitor(s, rightChoice(s));
    expect(r.event).toBe('yum');
    expect(visitorsScore(r.state)).toBe(R.rightPoints);
  });
  it('an instant pick, before quickFromMs, scores the plain points with no quick bonus', () => {
    let s = toVisitor(newVisitors(5, null));
    expect(pickVisitor(s, rightChoice(s)).state.score).toBe(R.rightPoints);
    s = { ...s, t: s.visitor!.arrivedAt + R.quickFromMs - 1 };
    expect(pickVisitor(s, rightChoice(s)).state.score).toBe(R.rightPoints);
  });
  it('exactly at half the patience still counts as quick', () => {
    let s = toVisitor(newVisitors(5, null));
    s = { ...s, t: s.visitor!.arrivedAt + s.visitor!.patience / 2 };
    expect(visitorsScore(pickVisitor(s, rightChoice(s)).state)).toBe(R.rightPoints + R.quickBonus);
  });
  it('a wrong snack costs wrongPenalty (never below 0), serves no one, and the visitor leaves', () => {
    const s = toVisitor(newVisitors(5, null));
    const r = pickVisitor(s, wrongChoice(s));
    expect(r.event).toBe('oops');
    expect(visitorsScore(r.state)).toBe(0);
    expect(r.state.served).toBe(0);
    expect(r.state.visitor).toBeNull();
    expect(pickVisitor({ ...s, score: 5 }, wrongChoice(s)).state.score).toBe(5 - R.wrongPenalty);
  });
  it('after a right pick the next visitor comes about gapMs later, and a pick in the gap is ignored', () => {
    let s = toVisitor(newVisitors(5, null));
    s = runTo(s, s.visitor!.arrivedAt + 500);
    const r = pickVisitor(s, rightChoice(s)).state;
    const gap = pickVisitor(r, 0);
    expect(gap.event).toBe('ignored');
    expect(gap.state).toBe(r);
    expect(runTo(r, r.t + R.gapMs - 20).visitor).toBeNull();
    expect(runTo(r, r.t + R.gapMs + 20).visitor?.index).toBe(1);
  });
  it('a wrong pick saves no time: the next visitor comes when it would have after a timeout', () => {
    const s = toVisitor(newVisitors(5, null));
    const v = s.visitor!;
    const r = pickVisitor(s, wrongChoice(s)).state;
    expect(r.nextAt).toBe(v.arrivedAt + v.patience + R.gapMs);
    expect(runTo(r, v.arrivedAt + v.patience + R.gapMs - 20).visitor).toBeNull();
    const after = runTo(r, v.arrivedAt + v.patience + R.gapMs + 20);
    expect(after.visitor?.index).toBe(1);
    // The same arrival time as when the visitor is left to time out.
    const timedOut = runTo(s, v.arrivedAt + v.patience + R.gapMs + 20);
    expect(after.visitor!.arrivedAt - timedOut.visitor!.arrivedAt).toBeLessThanOrEqual(16);
  });
  it('ignores out-of-range, fractional and NaN choices, and any pick after done', () => {
    const s = toVisitor(newVisitors(5, null));
    for (const c of [-1, 3, 1.5, NaN]) expect(pickVisitor(s, c)).toEqual({ state: s, event: 'ignored' });
    const d = runTo(newVisitors(5, 2000), DURATION);
    expect(d.done).toBe(true);
    expect(pickVisitor({ ...d, visitor: visitorAt(5, 0) }, 0).event).toBe('ignored');
  });
  it('a pick before the first visitor arrives is ignored', () => {
    expect(pickVisitor(newVisitors(5, null), 0).event).toBe('ignored');
  });
});

describe('scripted runs', () => {
  it('the same seed gives the same game', () => {
    expect(bot(11, 900)).toEqual(bot(11, 900));
  });
  it('a pick every ~1.5 s reaches tier 2, a slow 3 s one reaches tier 1', () => {
    for (const seed of SEEDS) {
      expect(gameTier(ID, visitorsScore(bot(seed, 1000)))).toBe(2);
      const slow = bot(seed, 1900);
      expect(gameTier(ID, visitorsScore(slow))).toBeGreaterThanOrEqual(1);
    }
  });
  it('doing nothing, or always picking wrong, is tier 0', () => {
    for (const seed of SEEDS) {
      expect(visitorsScore(runTo(newVisitors(seed, null), DURATION))).toBe(0);
      let s = newVisitors(seed, null);
      while (!s.done) {
        s = toVisitor(s);
        if (s.done) break;
        s = pickVisitor(s, wrongChoice(s)).state;
      }
      expect(gameTier(ID, visitorsScore(s))).toBe(0);
    }
  });
});

describe('mash resistance', () => {
  const MASH_SEEDS = Array.from({ length: 30 }, (_, i) => 3 + i * 7919);
  /** Blind mashing: pick option 0 every `every` ms, whoever is there. */
  function mash(seed: number, every: number): VisitorsState {
    let s = newVisitors(seed, null);
    for (let at = every; !s.done; at += every) {
      s = runTo(s, at);
      s = pickVisitor(s, 0).state;
    }
    return s;
  }
  // 100-300 ms are the brief's patterns; 700 ms guards a slower blind picker (max 28 of 30 on these seeds).
  it.each([100, 200, 300, 700])('always picking 0 every %i ms stays below tier 1 on every seed', (every) => {
    const scores = MASH_SEEDS.map((seed) => visitorsScore(mash(seed, every)));
    expect(Math.max(...scores)).toBeLessThan(GAME_TUNING.visitors.tiers[0]);
  });
});
