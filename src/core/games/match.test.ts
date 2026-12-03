import { describe, expect, it } from 'vitest';
import { GAME_TUNING } from '../../data';
import { gameTier } from './common';
import { deal, flipCard, matchScore, newMatch, stepMatch } from './match';
import type { MatchState } from './match';

const SEEDS = Array.from({ length: 50 }, (_, i) => 500 + i * 7919);
const MATCH_ID = 3;
const DURATION = GAME_TUNING.match.durationMs;

/** A state with a known layout: pairs sit side by side (0,0,1,1,...). */
const fixed = (): MatchState => ({ ...newMatch(1, null), faces: [0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5] });
const flip = (s: MatchState, i: number): MatchState => flipCard(s, i).state;

describe('deal', () => {
  it('is deterministic, and holds each face exactly twice', () => {
    for (const seed of SEEDS) {
      const d = deal(seed);
      expect(d).toEqual(deal(seed));
      expect(d).toHaveLength(12);
      for (let f = 0; f < 6; f++) expect(d.filter((x) => x === f)).toHaveLength(2);
    }
    expect(new Set(SEEDS.map((s) => deal(s).join())).size).toBeGreaterThan(40);
  });
});

describe('flipCard', () => {
  it('matching a pair keeps it up, and a miss shows for 800 ms then hides', () => {
    let r = flipCard(fixed(), 0);
    expect(r.event).toBe('flip');
    r = flipCard(r.state, 1);
    expect(r.event).toBe('match');
    expect(r.state.matched[0] && r.state.matched[1]).toBe(true);
    expect(r.state.pairs).toBe(1);
    expect(r.state.up).toEqual([]);

    r = flipCard(r.state, 2);
    r = flipCard(r.state, 4);
    expect(r.event).toBe('miss');
    expect(r.state.misses).toBe(1);
    expect(r.state.up).toEqual([2, 4]);
    expect(r.state.hideAt).toBe(r.state.t + 800);
    let s = stepMatch(r.state, 100);
    for (let i = 0; i < 6; i++) s = stepMatch(s, 100);
    expect(s.up).toEqual([2, 4]);
    s = stepMatch(s, 100);
    expect(s.t).toBe(800);
    expect(s.up).toEqual([]);
    expect(s.hideAt).toBeNull();
  });

  it('a third flip during a miss hides the two at once', () => {
    let s = flip(flip(fixed(), 0), 2);
    expect(s.hideAt).not.toBeNull();
    const r = flipCard(s, 5);
    expect(r.event).toBe('flip');
    expect(r.state.up).toEqual([5]);
    expect(r.state.hideAt).toBeNull();
    expect(r.state.misses).toBe(1);
    s = flip(r.state, 4);
    expect(s.pairs).toBe(1);
  });

  it('flipping a matched card, an up card or an out-of-range index is ignored', () => {
    const matched = flip(flip(fixed(), 0), 1);
    expect(flipCard(matched, 0).event).toBe('ignored');
    const one = flip(fixed(), 3);
    expect(flipCard(one, 3).event).toBe('ignored');
    expect(flipCard(one, -1).event).toBe('ignored');
    expect(flipCard(one, 12).event).toBe('ignored');
    expect(flipCard(one, 1.5).event).toBe('ignored');
    expect(flipCard(one, 3).state).toBe(one);
    const missed = flip(flip(fixed(), 0), 2);
    expect(flipCard(missed, 2).event).toBe('ignored');
    expect(flipCard(missed, 2).state.hideAt).toBe(missed.hideAt);
    expect(flipCard({ ...fixed(), done: true }, 0).event).toBe('ignored');
  });

  it('finding all 6 pairs ends the game at once', () => {
    let s = fixed();
    for (let p = 0; p < 6; p++) {
      expect(s.done).toBe(false);
      s = flip(flip(s, p * 2), p * 2 + 1);
    }
    expect(s.pairs).toBe(6);
    expect(s.done).toBe(true);
    expect(s.gaveUp).toBe(false);
  });
});

describe('matchScore', () => {
  const tierOf = (s: MatchState): { score: number; tier: number } => {
    const score = matchScore(s);
    return { score, tier: gameTier(MATCH_ID, score) };
  };
  it('score and tier', () => {
    const base = fixed();
    expect(tierOf({ ...base, pairs: 6, misses: 0 })).toEqual({ score: 80, tier: 2 });
    expect(tierOf({ ...base, pairs: 6, misses: 8 })).toEqual({ score: 64, tier: 2 });
    expect(tierOf({ ...base, pairs: 6, misses: 9 })).toEqual({ score: 62, tier: 1 });
    expect(tierOf({ ...base, pairs: 6, misses: 30 })).toEqual({ score: 60, tier: 1 });
    expect(tierOf({ ...base, pairs: 5, misses: 0 })).toEqual({ score: 50, tier: 0 });
  });
});

describe('a perfect-memory bot', () => {
  /** Flips unknown cards in order, remembers faces, completes a known pair as soon as it can. */
  function runBot(seed: number): MatchState {
    let s = newMatch(seed, null);
    const known = new Map<number, number>();
    const seen = (i: number): void => { known.set(i, s.faces[i]!); };
    for (let guard = 0; !s.done && guard < 500; guard++) {
      const pending = s.up.length === 1 && s.hideAt === null ? s.up[0]! : null;
      let pick = -1;
      if (pending !== null) {
        const face = s.faces[pending]!;
        for (const [i, f] of known) if (i !== pending && f === face && !s.matched[i]) pick = i;
      } else {
        const faces = new Map<number, number>();
        for (const [i, f] of known) if (!s.matched[i]) faces.set(f, (faces.get(f) ?? 0) + 1);
        for (const [i, f] of known) if (!s.matched[i] && faces.get(f) === 2) { pick = i; break; }
      }
      if (pick < 0) pick = s.faces.findIndex((_, i) => !s.matched[i] && !known.has(i) && !s.up.includes(i));
      if (pick < 0) pick = s.faces.findIndex((_, i) => !s.matched[i] && !s.up.includes(i));
      s = flip(s, pick);
      seen(pick);
      s = stepMatch(s, 100);
    }
    return s;
  }
  it('reaches tier 2 in at least 80% of 50 seeds', () => {
    expect(SEEDS).toHaveLength(50);
    const results = SEEDS.map(runBot);
    for (const r of results) expect(r.done && r.pairs === 6).toBe(true);
    const good = results.filter((r) => gameTier(MATCH_ID, matchScore(r)) === 2).length;
    expect(good).toBeGreaterThanOrEqual(40);
  });
});

describe('stepMatch', () => {
  it('the game ends at 90 s, or at give-up with gaveUp', () => {
    let s = newMatch(1, null);
    s = stepMatch({ ...s, t: DURATION - 100 }, 100);
    expect(s.done).toBe(true);
    expect(s.gaveUp).toBe(false);
    expect(stepMatch({ ...newMatch(1, null), t: DURATION - 200 }, 100).done).toBe(false);

    let g = newMatch(1, 30_000);
    expect(g.endAt).toBe(30_000);
    for (let i = 0; i < 299; i++) g = stepMatch(g, 100);
    expect(g.done).toBe(false);
    g = stepMatch(g, 100);
    expect(g.done).toBe(true);
    expect(g.gaveUp).toBe(true);
  });

  it('a 10 s step advances at most 100 ms', () => {
    const s = stepMatch(newMatch(1, null), 10_000);
    expect(s.t).toBe(100);
    expect(stepMatch(s, NaN).t).toBe(100);
    expect(stepMatch(s, -50).t).toBe(100);
  });
});
