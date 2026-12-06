import { COPY_RULES as R } from '../../data';
import { bopHole, newBop, stepBop } from './bop';
import type { BopResult, BopState } from './bop';
import { gapMs, litMs } from './copy';
import { clampDt } from './common';
import { flipCard, newMatch, stepMatch } from './match';
import type { FlipEvent, MatchState } from './match';

export type Side = 0 | 1;
export type DuoWinner = Side | 'draw' | null;

const other = (s: Side): Side => (s === 0 ? 1 : 0);
const compare = (a: number, b: number): DuoWinner => (a > b ? 0 : b > a ? 1 : 'draw');

// ---- Match: one board, players take turns ----

export interface DuoMatch { m: MatchState; turn: Side; pairs: [number, number] }

/** A shared board with no timer: it ends when every pair is found. */
export function newDuoMatch(seed: number): DuoMatch {
  return { m: { ...newMatch(seed, null), endAt: Infinity }, turn: 0, pairs: [0, 0] };
}

/**
 * The current player flips a card. A pair scores for them and keeps the turn. A miss passes the turn once its
 * cards turn down (by time, or at once if the next card is flipped first, which then belongs to the next player).
 */
export function duoFlip(d: DuoMatch, i: number): { d: DuoMatch; event: FlipEvent } {
  const pending = d.m.hideAt !== null;
  const { state, event } = flipCard(d.m, i);
  if (event === 'ignored') return { d, event };
  const turn = pending ? other(d.turn) : d.turn;
  const pairs: [number, number] = [d.pairs[0], d.pairs[1]];
  if (event === 'match') pairs[turn]++;
  return { d: { m: state, turn, pairs }, event };
}

export function stepDuoMatch(d: DuoMatch, dtMs: number): DuoMatch {
  const m = stepMatch(d.m, dtMs);
  const turned = d.m.up.length > 0 && m.up.length === 0 && d.m.hideAt !== null;
  return { ...d, m, turn: turned ? other(d.turn) : d.turn };
}

export function duoMatchWinner(d: DuoMatch): DuoWinner {
  return d.m.done ? compare(d.pairs[0], d.pairs[1]) : null;
}

// ---- Copy Me: players take turns repeating and extending one sequence ----

export type DuoCopyPhase = 'show' | 'repeat' | 'add' | 'over';
export type DuoCopyEvent = 'right' | 'added' | 'wrong' | 'ignored';
export interface DuoCopy {
  seq: number[]; turn: Side; phase: DuoCopyPhase;
  /** t when the current phase began. */
  phaseAt: number; t: number;
  /** Repeat phase: how many pads the player has got right. */
  pos: number; loser: Side | null;
}

export function newDuoCopy(): DuoCopy {
  return { seq: [], turn: 0, phase: 'add', phaseAt: 0, t: 0, pos: 0, loser: null };
}

const showPer = (n: number): number => litMs(n) + gapMs(n);

export function stepDuoCopy(d: DuoCopy, dtMs: number): DuoCopy {
  const t = d.t + clampDt(dtMs);
  if (d.phase !== 'show') return { ...d, t };
  if (t - d.phaseAt - R.leadMs < d.seq.length * showPer(d.seq.length)) return { ...d, t };
  return { ...d, t, phase: d.seq.length === 0 ? 'add' : 'repeat', phaseAt: t, pos: 0 };
}

/** The pad lit right now while the sequence is shown, else null. */
export function litDuoPad(d: DuoCopy): number | null {
  if (d.phase !== 'show') return null;
  const el = d.t - d.phaseAt - R.leadMs;
  if (el < 0) return null;
  const per = showPer(d.seq.length);
  const i = Math.floor(el / per);
  if (i >= d.seq.length) return null;
  return el - i * per < litMs(d.seq.length) ? d.seq[i]! : null;
}

export function duoPad(d: DuoCopy, pad: number): { d: DuoCopy; event: DuoCopyEvent } {
  if (d.phase === 'repeat') {
    if (pad !== d.seq[d.pos]) return { d: { ...d, phase: 'over', loser: d.turn }, event: 'wrong' };
    const pos = d.pos + 1;
    if (pos < d.seq.length) return { d: { ...d, pos }, event: 'right' };
    return { d: { ...d, pos, phase: 'add', phaseAt: d.t }, event: 'right' };
  }
  if (d.phase === 'add') {
    if (!Number.isInteger(pad) || pad < 0 || pad >= R.pads) return { d, event: 'ignored' };
    return {
      d: { ...d, seq: [...d.seq, pad], turn: other(d.turn), phase: 'show', phaseAt: d.t, pos: 0 },
      event: 'added',
    };
  }
  return { d, event: 'ignored' };
}

// ---- Burrow Bop: two boards, the same pop-ups, higher score wins ----

export interface DuoBop { a: BopState; b: BopState }

export function newDuoBop(seed: number): DuoBop {
  return { a: newBop(seed, null), b: newBop(seed, null) };
}

export function stepDuoBop(d: DuoBop, dtMs: number): DuoBop {
  return { a: stepBop(d.a, dtMs), b: stepBop(d.b, dtMs) };
}

export function duoBopHole(d: DuoBop, side: Side, hole: number): { d: DuoBop; event: BopResult } {
  const { state, event } = bopHole(side === 0 ? d.a : d.b, hole);
  return { d: side === 0 ? { ...d, a: state } : { ...d, b: state }, event };
}

export function duoBopWinner(d: DuoBop): DuoWinner {
  return d.a.done && d.b.done ? compare(d.a.score, d.b.score) : null;
}
