import { DRIFT_TRAITS, TRAITS, TUNING } from '../data';
import type { DriftKind } from '../data';
import { isGrownUp } from './growth';
import { hash32, hexToBytes } from './hash';
import { createRng } from './rng';
import type { Rng } from './rng';
import type { CoopId, DriftRecord, PetEntry, PetId, PetLife } from './types';

/** Neglect below this many ms is float dust from the decay maths, not a need at 0. */
const DUST_MS = 1;

export function freshDrift(coopAgeMs: number): DriftRecord {
  return { windowStart: coopAgeMs, neglectMs: 0, pampers: 0, neglectDays: 0, pamperDays: 0 };
}

/** Add `ms` of Coop time spent with a need at 0. No-op without a record or for ms <= 0. */
export function noteNeglect(life: PetLife, ms: number): PetLife {
  if (!life.drift || !(ms > 0)) return life;
  return { ...life, drift: { ...life.drift, neglectMs: life.drift.neglectMs + ms } };
}

/**
 * Count a pamper: care given while the served need was already at driftPamperAt or above. No-op without a record,
 * below the threshold, or within driftPamperGapMs (wall clock) of the last counted pamper. It counts toward the
 * record's current day, so care given before the tick that closes a Coop day counts toward that old day (accepted).
 */
export function notePamper(life: PetLife, servedBefore: number, now: number): PetLife {
  const d = life.drift;
  if (!d || servedBefore < TUNING.driftPamperAt) return life;
  // Too soon only when the last pamper is in the past and recent: a stamp in the future (the clock was set back)
  // does not block pampers.
  if (d.lastPamperAt !== undefined && now >= d.lastPamperAt && now - d.lastPamperAt < TUNING.driftPamperGapMs) return life;
  return { ...life, drift: { ...d, pampers: d.pampers + 1, lastPamperAt: now } };
}

/** The slot a drift to `kind` replaces: the first listed trait key the pet holds, else a coin flip. */
export function driftSlot(traits: readonly [number, number], kind: DriftKind, rng: Rng): 0 | 1 {
  const keys = traits.map((id) => TRAITS.find((t) => t.id === id)?.key);
  for (const key of DRIFT_TRAITS[kind].replaces) {
    const slot = keys.indexOf(key);
    if (slot === 0 || slot === 1) return slot;
  }
  return rng.int(2) === 0 ? 0 : 1;
}

export interface DriftChange { petId: PetId; from: number; to: number }

/**
 * Judge every Coop day that has closed since the record's windowStart (at most driftMaxWindows of them) and roll
 * any drift those days earned. The roll is seeded only by stored data (pet id, coop id, day index), so a retried op
 * or a second tab gets the same result. Returns at most one change: after a drift the cooldown, and the fact that
 * pampers belong only to the first judged day, rule out a second one in the same settle.
 */
export function settleDrift(entry: PetEntry, coopId: CoopId): { entry: PetEntry; change: DriftChange | null } {
  const { pet, life } = entry;
  if (!isGrownUp(pet)) return { entry, change: null };
  if (!life.drift) return { entry: { pet, life: { ...life, drift: freshDrift(pet.coopAgeMs) } }, change: null };

  const W = TUNING.driftWindowMs;
  const closed = Math.floor((pet.coopAgeMs - life.drift.windowStart) / W);
  if (closed <= 0) return { entry, change: null };

  const d: DriftRecord = { ...life.drift };
  let traits: [number, number] = [pet.genes.traits[0], pet.genes.traits[1]];
  let change: DriftChange | null = null;
  const judged = Math.min(closed, TUNING.driftMaxWindows);

  for (let i = 0; i < judged; i++) {
    const idx = Math.floor(d.windowStart / W);
    const n = Math.min(d.neglectMs, W);
    d.neglectMs -= n;
    const p = i === 0 ? d.pampers : 0;
    if (n >= TUNING.driftNeglectMs) {
      d.neglectDays += 1;
      d.pamperDays = 0;
    } else if (n < DUST_MS && p >= TUNING.driftPampersPerDay) {
      d.pamperDays += 1;
      d.neglectDays = 0;
    } else {
      d.neglectDays = 0;
      d.pamperDays = 0;
    }

    const end = d.windowStart + W;
    const cooled = d.lastDriftAt === undefined || end - d.lastDriftAt >= TUNING.driftCooldownMs;
    const kind: DriftKind | null =
      d.neglectDays >= TUNING.driftStreakDays ? 'aloof' : d.pamperDays >= TUNING.driftStreakDays ? 'clingy' : null;
    if (kind && cooled && !traits.includes(DRIFT_TRAITS[kind].id)) {
      const rng = createRng(hash32('drift', hexToBytes(pet.id), hexToBytes(coopId), idx));
      if (rng.chance(TUNING.driftChance)) {
        const slot = driftSlot(traits, kind, rng);
        const to = DRIFT_TRAITS[kind].id;
        change = { petId: pet.id, from: traits[slot], to };
        traits = slot === 0 ? [to, traits[1]] : [traits[0], to];
        d.lastDriftAt = end;
        d.neglectDays = 0;
        d.pamperDays = 0;
      }
    }
    d.windowStart = end;
    d.pampers = 0;
  }

  if (closed > TUNING.driftMaxWindows) d.windowStart += (closed - TUNING.driftMaxWindows) * W;
  d.neglectMs = Math.min(d.neglectMs, pet.coopAgeMs - d.windowStart);

  const nextPet = change ? { ...pet, genes: { ...pet.genes, traits } } : pet;
  return { entry: { pet: nextPet, life: { ...life, drift: d } }, change };
}
