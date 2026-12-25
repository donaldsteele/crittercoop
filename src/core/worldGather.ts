import {
  FORAGE_REGROW_MS, FORAGE_SPOTS, FORAGE_YIELD, GARDEN_BEDS, GARDEN_RIPEN_MS, GARDEN_YIELD, GATHER_DROPS,
  POND_DIP_MS, POND_WINDOW_MS, POND_WINDOW_SLOW_MS,
  ORCHARD_DROPS, ORCHARD_TREES, TREE_REGROW_MS, TREE_YIELD,
} from '../data';
import type { GatherKey } from '../data';
import { hash32 } from './hash';
import { createRng } from './rng';
import { seasonMode, seasonNow } from './season';
import { noteEvents } from './tally';
import type { CoopState, OpResult } from './types';

/** Gathering in the yard (v0.20.0): garden beds, bushes and the pond. Pure; slot numbering and hash labels are frozen. */

export type BedState = { kind: 'empty' } | { kind: 'dry' } | { kind: 'growing'; ripeAt: number } | { kind: 'ripe' };
export type ReelOutcome = 'caught' | 'early' | 'late';

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });
const validSlot = (slot: number, n: number): boolean => Number.isInteger(slot) && slot >= 0 && slot < n;

/** `count` items drawn by weight from a drop table. */
function draw(game: GatherKey, count: number, seed: number): Record<number, number> {
  return drawFrom(GATHER_DROPS[game], count, seed);
}

function drawFrom(table: readonly (readonly [number, number])[], count: number, seed: number): Record<number, number> {
  const rng = createRng(seed);
  const found: Record<number, number> = {};
  for (let i = 0; i < count; i++) {
    const id = rng.weighted(table);
    found[id] = (found[id] ?? 0) + 1;
  }
  return found;
}

/** Add finds to the pantry and count one gather. */
function withFinds(coop: CoopState, found: Record<number, number>, now: number): CoopState {
  const inventory = { ...coop.inventory };
  for (const [id, n] of Object.entries(found)) inventory[Number(id)] = (inventory[Number(id)] ?? 0) + n;
  return noteEvents({ ...coop, inventory }, ['gather'], now);
}

/** Where a bed is. A bed watered after `now` (a clock set back) is still growing. */
export function bedState(c: CoopState, slot: number, now: number): BedState {
  const bed = c.garden?.[slot];
  if (!bed) return { kind: 'empty' };
  if (bed.watered === undefined) return { kind: 'dry' };
  const ripeAt = bed.watered + GARDEN_RIPEN_MS;
  return now >= ripeAt ? { kind: 'ripe' } : { kind: 'growing', ripeAt };
}

export function plantBed(c: CoopState, slot: number, now: number): OpResult<{}> {
  if (!validSlot(slot, GARDEN_BEDS)) return fail('bad-slot');
  if (bedState(c, slot, now).kind !== 'empty') return fail('not-empty');
  return { ok: true, coop: { ...c, garden: { ...c.garden, [slot]: { planted: now } } } };
}

export function waterBed(c: CoopState, slot: number, now: number): OpResult<{ ripeAt: number }> {
  if (!validSlot(slot, GARDEN_BEDS)) return fail('bad-slot');
  const bed = c.garden?.[slot];
  if (!bed || bedState(c, slot, now).kind !== 'dry') return fail('not-dry');
  // A bed can never be watered before it was planted (a clock set back); saves hold watered >= planted.
  const watered = Math.max(now, bed.planted);
  return { ok: true, coop: { ...c, garden: { ...c.garden, [slot]: { planted: bed.planted, watered } } }, ripeAt: watered + GARDEN_RIPEN_MS };
}

export function pickBed(c: CoopState, slot: number, now: number): OpResult<{ found: Record<number, number> }> {
  if (!validSlot(slot, GARDEN_BEDS)) return fail('bad-slot');
  const bed = c.garden?.[slot];
  if (!bed || bedState(c, slot, now).kind !== 'ripe') return fail('not-ripe');
  const found = draw('berry-patch', GARDEN_YIELD, hash32('garden-pick', slot, bed.planted));
  const { [slot]: _picked, ...rest } = c.garden!;
  const { garden: _g, ...without } = c;
  const next: CoopState = Object.keys(rest).length > 0 ? { ...without, garden: rest } : without;
  return { ok: true, coop: withFinds(next, found, now), found };
}

/** When a bush has food again: never searched → 0; otherwise the time it has food again. */
export function spotReadyAt(c: CoopState, slot: number): number {
  const at = c.forage?.[slot];
  return at === undefined ? 0 : at + FORAGE_REGROW_MS;
}

export function searchSpot(c: CoopState, slot: number, now: number): OpResult<{ found: Record<number, number> }> {
  if (!validSlot(slot, FORAGE_SPOTS)) return fail('bad-slot');
  if (now < spotReadyAt(c, slot)) return fail('not-ready');
  const found = draw('forage', FORAGE_YIELD, hash32('forage-spot', slot, now));
  return { ok: true, coop: withFinds({ ...c, forage: { ...c.forage, [slot]: now } }, found, now), found };
}

/** When a fruit tree has fruit again: never shaken → 0; otherwise the time it has fruit again. */
export function treeReadyAt(c: CoopState, slot: number): number {
  const at = c.orchard?.[slot];
  return at === undefined ? 0 : at + TREE_REGROW_MS;
}

/** What a tree can drop now: the orchard table, plus the season's food while seasons are on. */
export function orchardDrops(c: CoopState, now: number): readonly (readonly [number, number])[] {
  return seasonMode(c.settings) === 'off' ? ORCHARD_DROPS : [...ORCHARD_DROPS, [seasonNow(c.settings, now).food, 3]];
}

export function shakeTree(c: CoopState, slot: number, now: number): OpResult<{ found: Record<number, number> }> {
  if (!validSlot(slot, ORCHARD_TREES)) return fail('bad-slot');
  if (now < treeReadyAt(c, slot)) return fail('not-ready');
  const found = drawFrom(orchardDrops(c, now), TREE_YIELD, hash32('orchard-shake', slot, now));
  return { ok: true, coop: withFinds({ ...c, orchard: { ...c.orchard, [slot]: now } }, found, now), found };
}

/** When the bobber dips for a cast at `castAt`. */
export function pondDipAt(castAt: number): number {
  const rng = createRng(hash32('pond-dip', castAt));
  return castAt + POND_DIP_MS[0] + rng.int(POND_DIP_MS[1] - POND_DIP_MS[0] + 1);
}

export function reelOutcome(castAt: number, reelAt: number, slow: boolean): ReelOutcome {
  const dip = pondDipAt(castAt);
  if (reelAt < dip) return 'early';
  return reelAt < dip + (slow ? POND_WINDOW_SLOW_MS : POND_WINDOW_MS) ? 'caught' : 'late';
}

/** Reel in: only a catch changes the coop (one fish, one gather). */
export function reelIn(
  c: CoopState, castAt: number, reelAt: number, slow: boolean, now: number,
): OpResult<{ outcome: ReelOutcome; found: Record<number, number> }> {
  const outcome = reelOutcome(castAt, reelAt, slow);
  if (outcome !== 'caught') return { ok: true, coop: c, outcome, found: {} };
  const found = draw('pond', 1, hash32('pond-catch', castAt));
  return { ok: true, coop: withFinds(c, found, now), outcome, found };
}
