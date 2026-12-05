import { TRAITS, TUNING } from '../data';
import { wellRested } from './bond';
import { noteNeglect } from './drift';
import { perkOf } from './trinketPerks';
import type { ActivityRefusal, Egg, Needs, Pet, PetEntry } from './types';

export type Mood = 'happy' | 'ok' | 'sad' | 'miserable';

const H = 3_600_000;
const I16_MIN = -32768;
const I16_MAX = 32767;

/** Per-hour decay for each need, after the product of the pet's trait multipliers. */
export function needRates(pet: Pet): Needs {
  const rates: Needs = { hunger: TUNING.hungerPerHour, fun: TUNING.funPerHour, energy: TUNING.energyPerHour };
  for (const id of pet.genes.traits) {
    const mul = TRAITS.find((t) => t.id === id)?.needsMul;
    if (!mul) continue;
    rates.hunger *= mul.hunger ?? 1;
    rates.fun *= mul.fun ?? 1;
    rates.energy *= mul.energy ?? 1;
  }
  return rates;
}

export function moodOf(needs: Needs): Mood {
  const avg = (needs.hunger + needs.fun + needs.energy) / 3;
  if (avg >= 70) return 'happy';
  if (avg >= 40) return 'ok';
  if (avg >= 15) return 'sad';
  return 'miserable';
}

export function isEggReady(egg: Egg, now: number): boolean {
  return egg.incubating && egg.hatchAt !== undefined && now >= egg.hatchAt;
}

/** Hours a value starting at `start` spends at 0 within `hours`, falling `rate` per hour. */
function hoursAtZero(start: number, rate: number, hours: number): number {
  if (start <= 0) return hours;
  if (rate <= 0) return 0;
  return Math.max(0, hours - start / rate);
}

/** Decay awake needs over `hours`. Returns new needs and hours any need sat at 0. */
function decayAwake(needs: Needs, rates: Needs, hours: number): { needs: Needs; zero: number } {
  const zero = Math.max(
    hoursAtZero(needs.hunger, rates.hunger, hours),
    hoursAtZero(needs.fun, rates.fun, hours),
    hoursAtZero(needs.energy, rates.energy, hours),
  );
  return {
    needs: {
      hunger: Math.max(0, needs.hunger - rates.hunger * hours),
      fun: Math.max(0, needs.fun - rates.fun * hours),
      energy: Math.max(0, needs.energy - rates.energy * hours),
    },
    zero,
  };
}

/**
 * Needs, age and careScore from `updatedAt` to `now`, with every decay rate scaled by `factor`. An away pet is
 * always awake, so `away` ignores sleep.
 */
function decay(entry: PetEntry, now: number, factor: number, away: boolean): PetEntry {
  const { pet, life } = entry;
  const elapsed = now - life.updatedAt;
  const base = needRates(pet);
  const perk = perkOf(life);
  const mul = perk.needsMul ?? {};
  const rates: Needs = {
    hunger: base.hunger * factor * (mul.hunger ?? 1),
    fun: base.fun * factor * (mul.fun ?? 1),
    energy: base.energy * factor * (mul.energy ?? 1),
  };
  const sleepRate = TUNING.sleepEnergyPerHour * (perk.sleepMul ?? 1);
  const hours = elapsed / H;
  let needs = life.needs;
  let sleeping = away ? false : life.sleeping;
  let awakeHours = hours;
  let zero = 0;
  let bond = life.bond;

  if (sleeping) {
    const toFull = Math.max(0, (100 - needs.energy) / sleepRate);
    const asleepHours = Math.min(hours, toFull);
    const hungerRate = rates.hunger * TUNING.sleepHungerFactor;
    zero += hoursAtZero(needs.hunger, hungerRate, asleepHours);
    needs = {
      hunger: Math.max(0, needs.hunger - hungerRate * asleepHours),
      fun: needs.fun,
      energy: hours >= toFull ? 100 : needs.energy + sleepRate * asleepHours,
    };
    awakeHours = hours - asleepHours;
    if (hours >= toFull) {
      sleeping = false;
      const rested = wellRested({ ...life, needs });
      needs = rested.needs;
      bond = rested.bond;
    }
  }

  if (awakeHours > 0) {
    const r = decayAwake(needs, rates, awakeHours);
    needs = r.needs;
    zero += r.zero;
  }

  const careScore = Math.min(I16_MAX, Math.max(I16_MIN, pet.careScore - Math.floor(zero)));
  // Drift neglect: any need at 0 while awake, only hunger while asleep (the same hours careScore counts).
  return {
    pet: { ...pet, coopAgeMs: pet.coopAgeMs + elapsed, careScore },
    life: noteNeglect({ ...life, needs, sleeping, updatedAt: now, ...(bond !== life.bond ? { bond } : {}) }, zero * H),
  };
}

/** Bring a pet's needs up to `now`. Never decides a runaway: only `checkRunaways` does that. */
export function advance(entry: PetEntry, now: number): PetEntry {
  const { pet, life } = entry;
  if (now - life.updatedAt <= 0) return entry;

  // The Meadow and a runaway freeze needs, age and careScore: only the clock moves.
  if (life.place === 'meadow' || life.ranAwayAt !== undefined) {
    return { pet, life: { ...life, updatedAt: now } };
  }

  const away = life.away;
  if (!away) return decay(entry, now, 1, false);
  // The away rate holds only until the trip's fixed endsAt; an unsettled pet past it drains at the normal rate.
  if (now <= away.endsAt) return decay(entry, now, TUNING.awayNeedsFactor, true);
  const atEnd = life.updatedAt < away.endsAt ? decay(entry, away.endsAt, TUNING.awayNeedsFactor, true) : entry;
  return decay(atEnd, now, 1, true);
}

/**
 * Whether a pet can explore, spar or play at `now`. Checks run in a fixed order: no-pet, in-meadow, ran-away, away, then
 * (after advancing) asleep and tired (energy below `minEnergy`).
 */
export function readiness(
  entry: PetEntry | undefined, now: number, minEnergy: number,
): { ok: true } | { ok: false; reason: ActivityRefusal } {
  if (!entry) return { ok: false, reason: 'no-pet' };
  if (entry.life.place === 'meadow') return { ok: false, reason: 'in-meadow' };
  if (entry.life.ranAwayAt !== undefined) return { ok: false, reason: 'ran-away' };
  if (entry.life.away) return { ok: false, reason: 'away' };
  const { life } = advance(entry, now);
  if (life.sleeping) return { ok: false, reason: 'asleep' };
  if (life.needs.energy < minEnergy) return { ok: false, reason: 'tired' };
  return { ok: true };
}
