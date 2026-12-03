import { TRAITS, TUNING } from '../data';
import type { Egg, Needs, Pet, PetEntry } from './types';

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

export function advance(entry: PetEntry, now: number): PetEntry {
  const { pet, life } = entry;
  const elapsed = now - life.updatedAt;
  if (elapsed <= 0) return entry;

  if (life.place === 'meadow') {
    return { pet, life: { ...life, updatedAt: now } };
  }

  const rates = needRates(pet);
  const hours = elapsed / H;
  let needs = life.needs;
  let sleeping = life.sleeping;
  let awakeHours = hours;
  let zero = 0;

  if (sleeping) {
    const toFull = Math.max(0, (100 - needs.energy) / TUNING.sleepEnergyPerHour);
    const asleepHours = Math.min(hours, toFull);
    const hungerRate = rates.hunger * TUNING.sleepHungerFactor;
    zero += hoursAtZero(needs.hunger, hungerRate, asleepHours);
    needs = {
      hunger: Math.max(0, needs.hunger - hungerRate * asleepHours),
      fun: needs.fun,
      energy: hours >= toFull ? 100 : needs.energy + TUNING.sleepEnergyPerHour * asleepHours,
    };
    awakeHours = hours - asleepHours;
    if (hours >= toFull) sleeping = false;
  }

  if (awakeHours > 0) {
    const r = decayAwake(needs, rates, awakeHours);
    needs = r.needs;
    zero += r.zero;
  }

  const careScore = Math.min(I16_MAX, Math.max(I16_MIN, pet.careScore - Math.floor(zero)));
  const ranAway = TUNING.runawayEnabled && now - life.lastCareAt >= TUNING.runawayAfterMs;

  return {
    pet: { ...pet, coopAgeMs: pet.coopAgeMs + elapsed, careScore },
    life: { ...life, needs, sleeping, updatedAt: now, ...(ranAway ? { ranAwayAt: now } : {}) },
  };
}
