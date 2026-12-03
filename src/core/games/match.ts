import { GAME_TUNING, MATCH_RULES as R } from '../../data';
import { createRng } from '../rng';
import { clampDt, endState } from './common';

const DURATION = GAME_TUNING.match.durationMs;
const CARDS = R.cols * R.rows;

export interface MatchState {
  t: number; endAt: number;
  /** Face (0..pairs-1) of each card. */
  faces: readonly number[];
  matched: readonly boolean[];
  /** Indices of the cards currently turned up and not yet matched (0..2). */
  up: readonly number[];
  /** When a showing mismatched pair turns down, or null. */
  hideAt: number | null;
  misses: number; pairs: number; done: boolean; gaveUp: boolean;
}
export type FlipEvent = 'flip' | 'match' | 'miss' | 'ignored';

/** Each face twice, Fisher–Yates shuffled. */
export function deal(seed: number): number[] {
  const rng = createRng(seed);
  const cards = Array.from({ length: CARDS }, (_, i) => i % R.pairs);
  for (let i = cards.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [cards[i], cards[j]] = [cards[j]!, cards[i]!];
  }
  return cards;
}

export function newMatch(seed: number, giveUp: number | null): MatchState {
  return {
    t: 0, endAt: Math.min(DURATION, giveUp ?? Infinity), faces: deal(seed),
    matched: Array.from({ length: CARDS }, () => false), up: [], hideAt: null,
    misses: 0, pairs: 0, done: false, gaveUp: false,
  };
}

export function flipCard(s: MatchState, i: number): { state: MatchState; event: FlipEvent } {
  if (s.done || !Number.isInteger(i) || i < 0 || i >= CARDS || s.matched[i] || s.up.includes(i)) {
    return { state: s, event: 'ignored' };
  }
  // A showing mismatch turns down at once, so fast players never wait.
  const showing = s.hideAt !== null ? [] : s.up;
  const base = { ...s, up: showing, hideAt: null };
  if (showing.length === 0) return { state: { ...base, up: [i] }, event: 'flip' };

  const first = showing[0]!;
  if (s.faces[first] === s.faces[i]) {
    const matched = s.matched.map((m, k) => m || k === first || k === i);
    const pairs = s.pairs + 1;
    return { state: { ...base, matched, up: [], pairs, done: pairs === R.pairs }, event: 'match' };
  }
  return {
    state: { ...base, up: [first, i], misses: s.misses + 1, hideAt: s.t + R.missShowMs },
    event: 'miss',
  };
}

export function stepMatch(s: MatchState, dtMs: number): MatchState {
  if (s.done) return s;
  const t = s.t + clampDt(dtMs);
  const hide = s.hideAt !== null && s.hideAt <= t;
  const end = endState(t, s.endAt, DURATION);
  return {
    ...s, t, up: hide ? [] : s.up, hideAt: hide ? null : s.hideAt,
    done: end.done, gaveUp: end.gaveUp,
  };
}

export function matchScore(s: MatchState): number {
  const perfect = s.pairs === R.pairs ? Math.max(0, R.perfectBonus - R.missCost * s.misses) : 0;
  return s.pairs * R.pairPoints + perfect;
}
