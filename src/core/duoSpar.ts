import type { Move, Plan, SparPayload } from './sharecode';
import { sideOf, simulateSpar } from './spar';
import type { SparBeat, SparResult } from './spar';
import { normalised } from './sparOps';

// Duo spar (core): two humans on one phone, one round at a time. A thin pure layer over simulateSpar, which
// stays untouched, like sparLive.ts but with both sides picking. Sim v1's beats for round k depend only on the
// moves up to round k, so a fight simulated with both sides' real picks so far, padded with 'guard', shows the
// same rounds 1..k as the finished fight. duoSpar.test.ts proves that with both sides padded.
// x and y are the entrants as passed in (0 and 1); the sim's canonical a/b order is mapped back via sideOf.

export interface DuoSpar {
  x: SparPayload;
  y: SparPayload;
  /** Picks so far for x and y, in round order. The payloads' own plans are placeholders. */
  picks: [Move[], Move[]];
}

type Round = 1 | 2 | 3;
type Side = 0 | 1;

export function startDuo(x: SparPayload, y: SparPayload): DuoSpar {
  return { x: normalised(x), y: normalised(y), picks: [[], []] };
}

/** Who picks first in a round: x in rounds 1 and 3, y in round 2. */
export function firstPicker(round: Round): Side {
  return round === 2 ? 1 : 0;
}

/** Rounds both sides have picked. */
const completed = (d: DuoSpar): number => Math.min(d.picks[0].length, d.picks[1].length);

/** Whose pick it is, or null once both sides have picked all three moves. */
export function turnOf(d: DuoSpar): { round: Round; side: Side } | null {
  const done = completed(d);
  if (done >= 3) return null;
  const round = (done + 1) as Round;
  const first = firstPicker(round);
  const side: Side = d.picks[first].length > done ? ((1 - first) as Side) : first;
  return { round, side };
}

export function pickDuo(d: DuoSpar, side: Side, move: Move): DuoSpar {
  const t = turnOf(d);
  if (!t || t.side !== side) throw new Error(`it is not side ${side}'s turn`);
  const picks: [Move[], Move[]] = [[...d.picks[0]], [...d.picks[1]]];
  picks[side].push(move);
  return { ...d, picks };
}

const padded = (picks: readonly Move[]): Plan => [picks[0] ?? 'guard', picks[1] ?? 'guard', picks[2] ?? 'guard'];
const paddedX = (d: DuoSpar): SparPayload => ({ ...d.x, plan: padded(d.picks[0]) });

/** The fight with both sides' picks so far, padded with 'guard'. Only completed rounds are meaningful. */
export function duoResult(d: DuoSpar): SparResult {
  return simulateSpar(paddedX(d), { ...d.y, plan: padded(d.picks[1]) });
}

export function duoRoundBeats(d: DuoSpar, round: Round): SparBeat[] {
  if (completed(d) < round) throw new Error(`round ${round} is not complete yet`);
  return duoResult(d).log.filter((b) => b.round === round);
}

/** Points for x and y over the completed rounds. */
export function duoScore(d: DuoSpar): [number, number] {
  const r = duoResult(d);
  const i = sideOf(r, paddedX(d)) === 'a' ? 0 : 1;
  let forX = 0, forY = 0;
  for (const round of r.rounds.slice(0, completed(d))) {
    forX += round.points[i]!;
    forY += round.points[1 - i]!;
  }
  return [forX, forY];
}

/** 0 if x won, 1 if y won. */
export function duoWinner(d: DuoSpar): Side {
  if (completed(d) < 3) throw new Error('both sides must pick all three moves first');
  const r = duoResult(d);
  return r.winner === sideOf(r, paddedX(d)) ? 0 : 1;
}
