import { TELL_TUNING } from '../data';
import { hash32 } from './hash';
import { createRng } from './rng';
import { MOVES } from './sharecode';
import type { Move, Plan, SparPayload } from './sharecode';
import { sideOf, simulateSpar } from './spar';
import type { SparBeat, SparResult } from './spar';
import { normalised } from './sparOps';

// Live spar (core): League and Sparring partner fights played one round at a time. A thin pure layer over
// simulateSpar, which stays untouched: sim v1's beats for round k depend only on the moves up to round k
// (the opponent's plan is fixed from the start), so a fight simulated with my first k real picks padded with
// 'guard' shows the same rounds 1..k as the finished fight. sparLive.test.ts proves that.

export interface LiveSpar {
  mine: SparPayload;
  theirs: SparPayload;
  /** My picks so far, in round order. `mine.plan` is a placeholder until there are three. */
  picks: Move[];
}

type Round = 1 | 2 | 3;

export function startLive(mine: SparPayload, theirs: SparPayload): LiveSpar {
  return { mine: normalised(mine), theirs: normalised(theirs), picks: [] };
}

/** The chance a tell shows the opponent's real move, from the Wits of the two snapshots. */
export function tellChance(live: LiveSpar): number {
  const diff = live.mine.pet.stats.wits - live.theirs.pet.stats.wits;
  return Math.min(TELL_TUNING.max, Math.max(TELL_TUNING.min, TELL_TUNING.base + diff * TELL_TUNING.perWit));
}

export function readOf(live: LiveSpar): 'sharp' | 'fair' | 'shaky' {
  const c = tellChance(live);
  return c >= TELL_TUNING.sharpFrom ? 'sharp' : c >= TELL_TUNING.fairFrom ? 'fair' : 'shaky';
}

/** What my pet thinks the opponent will do this round: the real move with tellChance, else one of the other two. */
export function tellFor(live: LiveSpar, round: Round): Move {
  const rng = createRng(hash32('tell', live.mine.nonce >>> 0, live.theirs.nonce >>> 0, round));
  const real = live.theirs.plan[round - 1]!;
  if (rng.next() < tellChance(live)) return real;
  const others = MOVES.filter((m) => m !== real);
  return others[rng.int(others.length)]!;
}

export function pickMove(live: LiveSpar, move: Move): LiveSpar {
  if (live.picks.length >= 3) throw new Error('all three moves are already picked');
  return { ...live, picks: [...live.picks, move] };
}

const padded = (picks: readonly Move[]): Plan => [picks[0] ?? 'guard', picks[1] ?? 'guard', picks[2] ?? 'guard'];

/** The fight with my picks so far, padded with 'guard'. Only rounds up to picks.length are meaningful. */
export function liveResult(live: LiveSpar): SparResult {
  return simulateSpar({ ...live.mine, plan: padded(live.picks) }, live.theirs);
}

export function roundBeats(live: LiveSpar, round: Round): SparBeat[] {
  if (live.picks.length < round) throw new Error(`round ${round} is not picked yet`);
  return liveResult(live).log.filter((b) => b.round === round);
}

/** Points after the rounds picked so far. */
export function liveScore(live: LiveSpar): { mine: number; theirs: number } {
  const r = liveResult(live);
  const i = sideOf(r, { ...live.mine, plan: padded(live.picks) }) === 'a' ? 0 : 1;
  let mine = 0, theirs = 0;
  for (const round of r.rounds.slice(0, live.picks.length)) {
    mine += round.points[i]!;
    theirs += round.points[1 - i]!;
  }
  return { mine, theirs };
}

export function finalMine(live: LiveSpar): SparPayload {
  if (live.picks.length < 3) throw new Error('pick all three moves first');
  return { ...live.mine, plan: padded(live.picks) };
}
