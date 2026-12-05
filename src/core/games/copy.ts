import { COPY_RULES as R, GAME_TUNING } from '../../data';
import { createRng } from '../rng';
import { endState, slices } from './common';

const DURATION = GAME_TUNING.copy.durationMs;

export const PAD_NAMES = ['Leaf', 'Sky', 'Sun', 'Rose'] as const;

export type CopyPhase = 'pause' | 'show' | 'input';
export type CopyPress = 'right' | 'round' | 'wrong' | 'over' | 'ignored';
/** What a step produced for the view to announce: the show began, a pad lit, or it is the player's turn. */
export type CopyEvent = { type: 'watch' } | { type: 'lit'; pad: number } | { type: 'your-turn' };

export interface CopyState {
  t: number; endAt: number;
  seq: readonly number[];
  /** The round being played: it shows the first `round` steps. */
  round: number;
  phase: CopyPhase;
  /** t when the current phase began. */
  phaseAt: number;
  /** Show phase: how many steps have lit so far. Input phase: how many the player has got right. */
  pos: number;
  mistakes: number;
  score: number; done: boolean; gaveUp: boolean;
  events: CopyEvent[];
}

/** The whole sequence, seeded: the same seed always gives the same pads. */
export function copySequence(seed: number): number[] {
  const rng = createRng(seed);
  return Array.from({ length: R.seqLen }, () => rng.int(R.pads));
}

export const litMs = (round: number): number => Math.max(R.litMin, R.litStart - R.litShrink * (round - 1));
export const gapMs = (round: number): number => Math.max(R.gapMin, R.gapStart - R.gapShrink * (round - 1));
/** How long the show of a round lasts: a short lead-in (so "Watch" is heard before the first pad), then the steps. */
export const showMs = (round: number): number => R.leadMs + round * (litMs(round) + gapMs(round));

export function newCopy(seed: number, giveUp: number | null): CopyState {
  return {
    t: 0, endAt: Math.min(DURATION, giveUp ?? Infinity), seq: copySequence(seed), round: 1, phase: 'pause', phaseAt: 0, pos: 0,
    mistakes: 0, score: 0, done: false, gaveUp: false, events: [],
  };
}

export const copyScore = (s: CopyState): number => s.score;

/** The pad lit right now (during a show), else null. */
export function litPad(s: CopyState): number | null {
  if (s.done || s.phase !== 'show') return null;
  const el = s.t - s.phaseAt - R.leadMs;
  if (el < 0) return null;
  const lit = litMs(s.round);
  const per = lit + gapMs(s.round);
  const i = Math.floor(el / per);
  if (i < 0 || i >= s.round) return null;
  return el - i * per < lit ? s.seq[i]! : null;
}

export function stepCopy(s: CopyState, dtMs: number): CopyState {
  if (s.done) return { ...s, events: [] };
  const cur = { ...s, events: [] as CopyEvent[] };
  for (const slice of slices(dtMs)) {
    cur.t += slice;
    if (cur.phase === 'pause' && cur.t - cur.phaseAt >= R.pauseMs) {
      cur.phase = 'show';
      cur.phaseAt = cur.t;
      cur.pos = 0;
      cur.events.push({ type: 'watch' });
    }
    if (cur.phase === 'show') {
      const per = litMs(cur.round) + gapMs(cur.round);
      const inShow = cur.t - cur.phaseAt - R.leadMs;
      // a step lights the moment its slot begins
      const begun = inShow < 0 ? 0 : Math.min(cur.round, Math.floor(inShow / per) + 1);
      while (cur.pos < begun) cur.events.push({ type: 'lit', pad: cur.seq[cur.pos++]! });
      if (inShow >= cur.round * per) {
        cur.phase = 'input';
        cur.phaseAt = cur.t;
        cur.pos = 0;
        cur.events.push({ type: 'your-turn' });
      }
    }
    const end = endState(cur.t, cur.endAt, DURATION);
    cur.done = end.done;
    cur.gaveUp = end.gaveUp;
    if (cur.done) break;
  }
  return cur;
}

/** The player presses a pad. Only the input phase takes presses; a show, a pause or the end ignores them. */
export function pressPad(s: CopyState, pad: number): { state: CopyState; event: CopyPress } {
  if (s.done || s.phase !== 'input') return { state: s, event: 'ignored' };
  if (pad === s.seq[s.pos]) {
    const score = s.score + 1;
    if (s.pos + 1 < s.round) return { state: { ...s, pos: s.pos + 1, score, events: [] }, event: 'right' };
    return {
      state: { ...s, score: score + s.round, round: s.round + 1, phase: 'pause', phaseAt: s.t, pos: 0, events: [] },
      event: 'round',
    };
  }
  const mistakes = s.mistakes + 1;
  if (mistakes >= R.maxMistakes) return { state: { ...s, mistakes, done: true, gaveUp: false, events: [] }, event: 'over' };
  return { state: { ...s, mistakes, phase: 'pause', phaseAt: s.t, pos: 0, events: [] }, event: 'wrong' };
}
