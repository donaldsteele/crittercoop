import { duoWinner, pickDuo, startDuo, turnOf } from './duoSpar';
import type { DuoSpar } from './duoSpar';
import { createRng } from './rng';
import { decodeGameNightCode, MOVES } from './sharecode';
import type { DecodeError, EntryPayload, Move, Placing, SparPayload, TrophyPayload } from './sharecode';
import type { CoopId, PetId } from './types';

// Game night tournament (core): a single-elimination bracket of 2 to 8 entry codes, played on one phone as duo
// spars. Pure and immutable: every operation returns a new Tournament. The UI keeps the latest one in storage.
// Round one has P slots (P = next power of two >= entrants); match m of a round is slots 2m and 2m+1, and its
// winner moves to slot m of the next round. A null slot in round one is a bye; a null slot later is still to come.

export interface Entrant { code: string; coopId: CoopId; petId: PetId; name: string; coopName: string; own: boolean }

export interface Tournament {
  v: 1;
  nightId: number;
  createdAt: number;
  entrants: Entrant[];
  /** Entrant indexes per slot, per round. Empty before the bracket starts. */
  rounds: (number | null)[][];
  /** The match being played, with the picks so far. */
  current: { round: number; match: number; picks: [Move[], Move[]] } | null;
  /** winners[r][m] is the entrant index that won match m of round r. */
  winners: (number | null)[][];
}

export type AddRefusal = 'full' | 'duplicate' | 'started';

export const MIN_ENTRANTS = 2;
export const MAX_ENTRANTS = 8;

const started = (t: Tournament): boolean => t.rounds.length > 0;
const samePet = (e: Entrant, coopId: string, petId: string): boolean =>
  e.coopId.toLowerCase() === coopId.toLowerCase() && e.petId.toLowerCase() === petId.toLowerCase();

export function newTournament(nightId: number, createdAt: number): Tournament {
  return { v: 1, nightId, createdAt, entrants: [], rounds: [], current: null, winners: [] };
}

function decodeEntry(code: string): { ok: true; payload: EntryPayload } | { ok: false; reason: 'not-entry' | DecodeError } {
  const d = decodeGameNightCode(code);
  if (!d.ok) return { ok: false, reason: d.error === 'not-game-night' ? 'not-entry' : d.error };
  if (d.kind !== 'entry') return { ok: false, reason: 'not-entry' };
  return { ok: true, payload: d.payload };
}

export function addEntrant(
  t: Tournament, code: string, own: boolean,
): { ok: true; t: Tournament } | { ok: false; reason: AddRefusal | 'not-entry' | DecodeError } {
  if (started(t)) return { ok: false, reason: 'started' };
  const d = decodeEntry(code);
  if (!d.ok) return d;
  const { pet, senderCoopId, senderCoopName } = d.payload;
  if (t.entrants.some((e) => samePet(e, senderCoopId, pet.id))) return { ok: false, reason: 'duplicate' };
  if (t.entrants.length >= MAX_ENTRANTS) return { ok: false, reason: 'full' };
  const entrant: Entrant = { code, coopId: senderCoopId, petId: pet.id, name: pet.name, coopName: senderCoopName, own };
  return { ok: true, t: { ...t, entrants: [...t.entrants, entrant] } };
}

/** Before the bracket starts only. */
export function removeEntrant(t: Tournament, index: number): Tournament {
  if (started(t)) throw new Error('the bracket has started');
  if (!Number.isInteger(index) || index < 0 || index >= t.entrants.length) throw new Error(`no entrant ${index}`);
  return { ...t, entrants: t.entrants.filter((_, i) => i !== index) };
}

const bracketSize = (n: number): number => {
  let p = 1;
  while (p < n) p *= 2;
  return p;
};

function shuffled<T>(items: readonly T[], rng: ReturnType<typeof createRng>): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** Shuffles the entrants into the bracket. Byes go to random round-one matches, at most one per match. */
export function startBracket(t: Tournament, seed: number): Tournament {
  if (started(t)) throw new Error('the bracket has already started');
  const n = t.entrants.length;
  if (n < MIN_ENTRANTS || n > MAX_ENTRANTS) throw new Error(`a bracket needs ${MIN_ENTRANTS} to ${MAX_ENTRANTS} entrants`);
  const rng = createRng(seed);
  const order = shuffled(t.entrants.map((_, i) => i), rng);
  const size = bracketSize(n);
  const matches = size / 2;
  const byeMatches = new Set(shuffled(Array.from({ length: matches }, (_, m) => m), rng).slice(0, size - n));
  const first: (number | null)[] = [];
  for (let m = 0; m < matches; m++) {
    first.push(order.shift()!);
    first.push(byeMatches.has(m) ? null : order.shift()!);
  }
  const rounds: (number | null)[][] = [first];
  const winners: (number | null)[][] = [];
  for (let len = size; len > 1; len /= 2) {
    if (len < size) rounds.push(Array<number | null>(len).fill(null));
    winners.push(Array<number | null>(len / 2).fill(null));
  }
  let out: Tournament = { ...t, rounds, winners, current: null };
  for (const m of byeMatches) out = recordWinner(out, 0, m, first[2 * m]!);
  return out;
}

function recordWinner(t: Tournament, round: number, match: number, winner: number): Tournament {
  const winners = t.winners.map((w) => [...w]);
  const rounds = t.rounds.map((r) => [...r]);
  winners[round]![match] = winner;
  if (round + 1 < rounds.length) rounds[round + 1]![match] = winner;
  return { ...t, rounds, winners };
}

/** The next match to play, in round then match order, or null before the start and after the final. */
export function nextMatch(t: Tournament): { round: number; match: number; a: number; b: number } | null {
  for (let r = 0; r < t.rounds.length; r++) {
    const slots = t.rounds[r]!;
    for (let m = 0; m < slots.length / 2; m++) {
      const a = slots[2 * m], b = slots[2 * m + 1];
      if (t.winners[r]![m] === null && a != null && b != null) return { round: r, match: m, a, b };
    }
  }
  return null;
}

function sparSide(e: Entrant): SparPayload {
  const d = decodeEntry(e.code);
  if (!d.ok) throw new Error(`entrant ${e.name} has no entry code`);
  const { pet, senderCoopId, senderCoopName, nonce } = d.payload;
  return { pet, senderCoopId, senderCoopName, plan: ['guard', 'guard', 'guard'], nonce, simVersion: 1, replyTo: 0 };
}

/** The duo spar for a match: side 0 is the match's first slot, side 1 its second, with the stored picks. */
export function duoFor(t: Tournament, round: number, match: number): DuoSpar {
  const a = t.rounds[round]?.[2 * match], b = t.rounds[round]?.[2 * match + 1];
  if (a == null || b == null) throw new Error(`match ${match} of round ${round} has no two entrants`);
  const d = startDuo(sparSide(t.entrants[a]!), sparSide(t.entrants[b]!));
  const c = t.current;
  if (!c || c.round !== round || c.match !== match) return d;
  return { ...d, picks: [[...c.picks[0]], [...c.picks[1]]] };
}

/** Records a pick in the next match, starting it if needed. pickDuo throws when it isn't that side's turn. */
export function savePick(t: Tournament, side: 0 | 1, move: Move): Tournament {
  const next = nextMatch(t);
  if (!next) throw new Error('no match to play');
  const picked = pickDuo(duoFor(t, next.round, next.match), side, move);
  return { ...t, current: { round: next.round, match: next.match, picks: picked.picks } };
}

/** Records the finished current match's winner, advances it, and clears `current`. */
export function finishMatch(t: Tournament): Tournament {
  const c = t.current;
  if (!c) throw new Error('no match in progress');
  const d = duoFor(t, c.round, c.match);
  const winner = t.rounds[c.round]![2 * c.match + duoWinner(d)]!;
  return { ...recordWinner(t, c.round, c.match, winner), current: null };
}

export function champion(t: Tournament): number | null {
  return t.winners[t.winners.length - 1]?.[0] ?? null;
}

/** Per entrant, once there is a champion. Losing in round r (1-based) of R places min(4, R - r + 2). */
export function placings(t: Tournament): Placing[] {
  const champ = champion(t);
  if (champ === null) throw new Error('the tournament has no champion yet');
  const R = t.rounds.length;
  const places: Placing[] = t.entrants.map(() => 1);
  t.winners.forEach((ws, r) => ws.forEach((w, m) => {
    const loser = t.rounds[r]![2 * m] === w ? t.rounds[r]![2 * m + 1] : t.rounds[r]![2 * m];
    if (loser != null) places[loser] = Math.min(4, R - (r + 1) + 2) as Placing;
  }));
  return places;
}

export function tournamentTrophy(t: Tournament, at: number): TrophyPayload {
  const places = placings(t);
  const champ = t.entrants[champion(t)!]!;
  return {
    nightId: t.nightId, at, size: t.entrants.length, championName: champ.name, championCoopName: champ.coopName,
    results: t.entrants.map((e, i) => ({ coopId: e.coopId, petId: e.petId, place: places[i]! })),
  };
}

// Shape check for a stored tournament: anything hand-edited, older or inconsistent is refused, so the UI can
// trust every invariant the operations above rely on.

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const isU32 = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 0 && (x as number) <= 0xffffffff;
const isIndex = (x: unknown, n: number): x is number => Number.isInteger(x) && (x as number) >= 0 && (x as number) < n;

function validEntrant(x: unknown): x is Entrant {
  if (!isObj(x)) return false;
  const { code, coopId, petId, name, coopName, own } = x;
  if (typeof code !== 'string' || typeof coopId !== 'string' || typeof petId !== 'string') return false;
  if (typeof name !== 'string' || typeof coopName !== 'string' || typeof own !== 'boolean') return false;
  const d = decodeEntry(code);
  return d.ok && samePet(x as unknown as Entrant, d.payload.senderCoopId, d.payload.pet.id);
}

function validBracket(t: Tournament): boolean {
  const n = t.entrants.length;
  if (t.rounds.length === 0) return t.winners.length === 0 && t.current === null;
  if (n < MIN_ENTRANTS) return false;
  const size = bracketSize(n);
  const R = Math.log2(size);
  if (!Array.isArray(t.rounds) || t.rounds.length !== R || !Array.isArray(t.winners) || t.winners.length !== R) return false;
  for (let r = 0; r < R; r++) {
    const slots = t.rounds[r], ws = t.winners[r];
    const len = size >> r;
    if (!Array.isArray(slots) || slots.length !== len || !Array.isArray(ws) || ws.length !== len / 2) return false;
    if (!slots.every((s) => s === null || isIndex(s, n)) || !ws.every((w) => w === null || isIndex(w, n))) return false;
  }
  const first = t.rounds[0]!;
  const seen = first.filter((s) => s !== null);
  if (seen.length !== n || new Set(seen).size !== n) return false;
  for (let r = 0; r < R; r++) {
    const slots = t.rounds[r]!;
    for (let m = 0; m < slots.length / 2; m++) {
      const a = slots[2 * m], b = slots[2 * m + 1], w = t.winners[r]![m];
      if (r === 0 && a === null && b === null) return false;
      const bye = r === 0 && (a === null || b === null);
      if (bye && w !== (a ?? b)) return false;
      if (w !== null && w !== a && w !== b) return false;
      if (r + 1 < R && t.rounds[r + 1]![m] !== w) return false;
    }
  }
  return true;
}

function validCurrent(t: Tournament): boolean {
  const c: unknown = t.current;
  if (c === null) return true;
  if (!isObj(c) || !Array.isArray(c.picks) || c.picks.length !== 2) return false;
  const next = nextMatch(t);
  if (!next || c.round !== next.round || c.match !== next.match) return false;
  const picks = c.picks as unknown[];
  if (!picks.every((p) => Array.isArray(p) && p.length <= 3 && p.every((m) => MOVES.includes(m as Move)))) return false;
  // Replay the picks in turn order: they must be exactly a sequence pickDuo accepts.
  const want = picks as [Move[], Move[]];
  let d = duoFor({ ...t, current: null }, next.round, next.match);
  for (let turn = turnOf(d); turn; turn = turnOf(d)) {
    const move = want[turn.side][d.picks[turn.side].length];
    if (move === undefined) break;
    d = pickDuo(d, turn.side, move);
  }
  return d.picks[0].length === want[0].length && d.picks[1].length === want[1].length;
}

/** True when x is a whole, consistent tournament. */
export function isTournament(x: unknown): x is Tournament {
  try {
    if (!isObj(x) || x.v !== 1 || !isU32(x.nightId) || !isNum(x.createdAt)) return false;
    if (!Array.isArray(x.entrants) || x.entrants.length > MAX_ENTRANTS || !x.entrants.every(validEntrant)) return false;
    const entrants = x.entrants as Entrant[];
    if (entrants.some((e, i) => entrants.findIndex((f) => samePet(f, e.coopId, e.petId)) !== i)) return false;
    if (!Array.isArray(x.rounds) || !Array.isArray(x.winners)) return false;
    const t = x as unknown as Tournament;
    return validBracket(t) && validCurrent(t);
  } catch {
    return false;
  }
}
