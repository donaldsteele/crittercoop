import { FEARS, SPAR_EVENTS, SPAR_PLAN_LEANS, SPAR_TRAIT_EFFECTS, SPAR_TUNING, TRAITS } from '../data';
import type { SparTraitEffect } from '../data';
import { hash32, hexToBytes } from './hash';
import { createRng } from './rng';
import type { Rng } from './rng';
import { MOVES, SPAR_SIM_VERSION, decodeAnyCode, encodeSparBytes, encodeSparCode } from './sharecode';
import type { Move, Plan, SparPayload } from './sharecode';
import type { Pet, Stats } from './types';

// Spar simulation v1 (spec §4 and §11). Pure and deterministic: the result depends only on the two
// payloads, never on their order. Frozen from the first public deploy; the golden fixtures in
// tests/fixtures/spar.v1.json lock it. Never change v1 behaviour: retune with a new simVersion.

export type EffMove = Move | 'flinch';
export interface SparBeat {
  kind: 'event' | 'reveal' | 'moment' | 'clash' | 'score' | 'finale' | 'result';
  /** 1-3 for beats inside a round, 0 for the finale and the result. */
  round: 0 | 1 | 2 | 3;
  side?: 'a' | 'b';
  /** Stable text key the UI maps to copy, e.g. 'clash.pounce-beats-trick' or 'moment.trip'. */
  key: string;
  /** reveal: the planned moves; clash: the effective moves. */
  moves?: [EffMove, EffMove];
  /** clash on the same move: stat + luck totals; score and result: running point totals; finale.showoff: roll totals. */
  points?: [number, number];
}
export interface SparResult {
  /**
   * The normalised (encoded and decoded) payloads in canonical order (spec §11): lower nonce first,
   * then lower pet ID, then lower encoded bytes.
   */
  a: SparPayload; b: SparPayload;
  rounds: { moves: [EffMove, EffMove]; points: [number, number] }[];
  points: [number, number]; finale: boolean; winner: 'a' | 'b';
  event: { key: string; round: 1 | 2 | 3 };
  log: SparBeat[];
  /** `${lowNonceHex8}:${highNonceHex8}`, the once-only key for applying a fight's effects. */
  key: string;
}

/**
 * Sim v1 draws its arena event uniformly from the first 6 rows of SPAR_EVENTS. Frozen: appending
 * events must not change v1 fights; a larger pool needs simVersion 2.
 */
export const V1_EVENT_COUNT = 6;

type SideKey = 'a' | 'b';
type Round = 1 | 2 | 3;

const STAT_OF: Record<Move, keyof Stats> = { pounce: 'brawn', guard: 'speed', trick: 'wits' };
const BEATS: Record<Move, Move> = { pounce: 'trick', trick: 'guard', guard: 'pounce' };

const traitKeys = (pet: Pet): string[] =>
  pet.genes.traits.map((id) => TRAITS.find((t) => t.id === id)?.key).filter((k): k is string => k !== undefined);

interface Fighter {
  side: SideKey;
  p: SparPayload;
  effects: [string, SparTraitEffect][];
  fearKey: string | undefined;
  has: (flag: 'fearImmune' | 'trips' | 'dozes' | 'dramatic') => boolean;
  tripped: boolean;
  dozed: boolean;
  lostLastRound: boolean;
  roundsLost: number;
}

function fighter(side: SideKey, p: SparPayload): Fighter {
  const effects = traitKeys(p.pet)
    .map((k) => [k, SPAR_TRAIT_EFFECTS[k]] as const)
    .filter((e): e is [string, SparTraitEffect] => e[1] !== undefined);
  return {
    side, p, effects,
    fearKey: FEARS.find((f) => f.id === p.pet.genes.fear)?.key,
    has: (flag) => effects.some(([, e]) => e[flag] === true),
    tripped: false, dozed: false, lostLastRound: false, roundsLost: 0,
  };
}

/** The effective stat for `move` this round, plus the traits that boosted it. Never draws. */
function statFor(f: Fighter, move: Move, round: Round): { stat: number; boosts: string[] } {
  const which = STAT_OF[move];
  let stat = f.p.pet.stats[which];
  const boosts: string[] = [];
  for (const [key, e] of f.effects) {
    let bonus = 0;
    if (e.moveBonus?.move === move) bonus += e.moveBonus.amount;
    if (e.round1Bonus && round === 1) bonus += e.round1Bonus;
    if (e.afterLossBrawn && f.lostLastRound && which === 'brawn') bonus += e.afterLossBrawn;
    if (bonus) {
      stat += bonus;
      boosts.push(key);
    }
  }
  return { stat, boosts };
}

function compareBytes(x: Uint8Array, y: Uint8Array): number {
  for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return x[i]! - y[i]!;
  return x.length - y.length;
}

/** Canonical side order (spec §11): nonce as unsigned, then pet ID hex, then the encoded spar bytes. */
function compareSides(x: SparPayload, y: SparPayload): number {
  const nx = x.nonce >>> 0;
  const ny = y.nonce >>> 0;
  if (nx !== ny) return nx < ny ? -1 : 1;
  if (x.pet.id !== y.pet.id) return x.pet.id < y.pet.id ? -1 : 1;
  return compareBytes(encodeSparBytes(x), encodeSparBytes(y));
}

const hex8 = (n: number): string => (n >>> 0).toString(16).padStart(8, '0');

/**
 * Round-trips a payload through its spar code, so the sim only ever sees what a code can carry
 * (rounded and clamped stats, lowercase IDs, sanitized names) and both phones get identical inputs.
 */
function normalise(p: SparPayload): SparPayload {
  if (p.simVersion !== SPAR_SIM_VERSION) throw new Error(`unsupported spar sim version ${p.simVersion}`);
  const d = decodeAnyCode(encodeSparCode(p));
  if (!d.ok || d.kind !== 'spar') throw new Error(`spar payload does not round-trip: ${d.ok ? d.kind : d.error}`);
  return d.payload;
}

export function simulateSpar(rawX: SparPayload, rawY: SparPayload): SparResult {
  const x = normalise(rawX);
  const y = normalise(rawY);
  const [a, b] = compareSides(x, y) <= 0 ? [x, y] : [y, x];
  const seed = hash32('spar-v1', a.nonce >>> 0, b.nonce >>> 0, hexToBytes(a.pet.id), hexToBytes(b.pet.id));
  const rng = createRng(seed);
  const fa = fighter('a', a);
  const fb = fighter('b', b);
  const sides: [Fighter, Fighter] = [fa, fb];
  const log: SparBeat[] = [];

  // 1-2: the arena event and its round.
  const event = SPAR_EVENTS[rng.int(V1_EVENT_COUNT)]!;
  const eventRound = rng.range(1, 3) as Round;

  const totals: [number, number] = [0, 0];
  const rounds: SparResult['rounds'] = [];

  for (const round of [1, 2, 3] as const) {
    const i = round - 1;
    if (round === eventRound) log.push({ kind: 'event', round, key: `event.${event.key}` });
    const planned: [Move, Move] = [a.plan[i]!, b.plan[i]!];
    log.push({ kind: 'reveal', round, key: 'reveal', moves: [...planned] });
    const eff: [EffMove, EffMove] = [...planned];

    // Fear flinches never draw.
    if (round === eventRound) {
      sides.forEach((f, s) => {
        if (f.fearKey !== event.fearKey) return;
        if (f.has('fearImmune')) {
          log.push({ kind: 'moment', round, side: f.side, key: 'moment.brave-steady' });
        } else {
          eff[s] = 'flinch';
          log.push({ kind: 'moment', round, side: f.side, key: 'moment.fear' });
        }
      });
    }

    // 3.1-3.2: chance moments, side A then side B, each drawing only what it needs.
    sides.forEach((f, s) => {
      if (round === 3 && !f.dozed && eff[s] !== 'flinch' && f.has('dozes')) {
        if (rng.chance(SPAR_TUNING.dozeChance)) {
          f.dozed = true;
          eff[s] = 'flinch';
          log.push({ kind: 'moment', round, side: f.side, key: 'moment.doze' });
        }
      }
      if (!f.tripped && eff[s] === 'pounce' && f.has('trips')) {
        if (rng.chance(SPAR_TUNING.tripChance)) {
          f.tripped = true;
          eff[s] = 'flinch';
          log.push({ kind: 'moment', round, side: f.side, key: 'moment.trip' });
        }
      }
    });

    // Stat bonuses for the moves actually played.
    const stats = sides.map((f, s) => {
      const m = eff[s]!;
      if (m === 'flinch') return 0;
      const { stat, boosts } = statFor(f, m, round);
      for (const key of boosts) log.push({ kind: 'moment', round, side: f.side, key: `moment.${key}` });
      return stat;
    }) as [number, number];

    const pts: [number, number] = [0, 0];
    let scoreKey: string;
    let scoreSide: SideKey | undefined;
    const [ma, mb] = eff;

    if (ma === 'flinch' && mb === 'flinch') {
      log.push({ kind: 'clash', round, key: 'clash.both-flinch', moves: [...eff] });
      scoreKey = 'score.none';
    } else if (ma === 'flinch' || mb === 'flinch') {
      const w = ma === 'flinch' ? 1 : 0;
      scoreSide = sides[w]!.side;
      log.push({ kind: 'clash', round, side: scoreSide, key: 'clash.flinch', moves: [...eff] });
      pts[w] = 1;
      scoreKey = 'score.hit';
    } else if (ma === mb) {
      // 3.3: same-move luck, A then B.
      const ta = stats[0] + rng.range(0, SPAR_TUNING.sameMoveLuck);
      const tb = stats[1] + rng.range(0, SPAR_TUNING.sameMoveLuck);
      log.push({ kind: 'clash', round, key: `clash.same-${ma}`, moves: [...eff], points: [ta, tb] });
      if (ta === tb) {
        scoreKey = 'score.even';
      } else {
        const w = ta > tb ? 0 : 1;
        pts[w] = 1;
        scoreSide = sides[w]!.side;
        scoreKey = 'score.luck';
      }
    } else {
      const w = BEATS[ma] === mb ? 0 : 1;
      const l = 1 - w;
      log.push({ kind: 'clash', round, side: sides[w]!.side, key: `clash.${eff[w]}-beats-${eff[l]}`, moves: [...eff] });
      const gap = stats[w]! - stats[l]!;
      if (gap >= SPAR_TUNING.critGap) {
        pts[w] = 2;
        scoreSide = sides[w]!.side;
        scoreKey = 'score.critical';
      } else if (-gap >= SPAR_TUNING.critGap) {
        scoreSide = sides[l]!.side; // the side holding its ground
        scoreKey = 'score.standoff';
      } else {
        pts[w] = 1;
        scoreSide = sides[w]!.side;
        scoreKey = 'score.hit';
      }
    }

    totals[0] += pts[0];
    totals[1] += pts[1];
    const score: SparBeat = { kind: 'score', round, key: scoreKey, points: [totals[0], totals[1]] };
    if (scoreSide) score.side = scoreSide;
    log.push(score);
    rounds.push({ moves: [...eff], points: pts });
    sides.forEach((f, s) => {
      f.lostLastRound = pts[1 - s]! > 0;
      if (f.lostLastRound) f.roundsLost++;
    });
  }

  let winner: SideKey;
  const finale = totals[0] === totals[1];
  if (!finale) {
    winner = totals[0] > totals[1] ? 'a' : 'b';
  } else {
    // 4: finale luck A, luck B, then a tie-break draw only if still equal.
    const rolls = sides.map((f) => {
      const bonus = f.has('dramatic') ? f.roundsLost * SPAR_TUNING.dramaticBonus : 0;
      if (bonus) log.push({ kind: 'moment', round: 0, side: f.side, key: 'moment.dramatic' });
      return f.p.pet.stats.charm + bonus;
    }) as [number, number];
    rolls[0] += rng.range(0, SPAR_TUNING.finaleLuck);
    rolls[1] += rng.range(0, SPAR_TUNING.finaleLuck);
    log.push({ kind: 'finale', round: 0, key: 'finale.showoff', points: [rolls[0], rolls[1]] });
    if (rolls[0] !== rolls[1]) {
      winner = rolls[0] > rolls[1] ? 'a' : 'b';
    } else {
      winner = rng.int(2) === 0 ? 'a' : 'b';
      log.push({ kind: 'finale', round: 0, side: winner, key: 'finale.tie-break' });
    }
  }
  log.push({ kind: 'result', round: 0, side: winner, key: `result.${winner}-wins`, points: [totals[0], totals[1]] });

  return {
    a, b, rounds, points: totals, finale, winner,
    event: { key: event.key, round: eventRound },
    log, key: `${hex8(a.nonce)}:${hex8(b.nonce)}`,
  };
}

/** Which side `mine` (the payload passed in, or an equal decoded copy) ended up on. */
export function sideOf(r: SparResult, mine: SparPayload): 'a' | 'b' {
  if (r.a === mine) return 'a';
  if (r.b === mine) return 'b';
  const bytes = encodeSparBytes(mine);
  if (compareBytes(bytes, encodeSparBytes(r.a)) === 0) return 'a';
  if (compareBytes(bytes, encodeSparBytes(r.b)) === 0) return 'b';
  throw new Error('payload is not in this fight');
}

/** "Let <name> decide": a personality-weighted plan (spec §4.5). */
export function pickPlan(pet: Pet, rng: Rng): Plan {
  const keys = traitKeys(pet);
  const weights = MOVES.map((m) => [m, 1 + SPAR_PLAN_LEANS[m].filter((k) => keys.includes(k)).length] as const);
  return [rng.weighted(weights), rng.weighted(weights), rng.weighted(weights)];
}
