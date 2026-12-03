import { GAME_TUNING, PLAY_TRAIT_EFFECTS, TRAITS, TUNING, gameKeyOf } from '../../data';
import type { PlayTraitEffect } from '../../data';
import { newEggId } from '../env';
import type { Env } from '../env';
import { hash32 } from '../hash';
import { createRng } from '../rng';
import type { Pet } from '../types';

export type Tier = 0 | 1 | 2;
export interface GameResult { sessionId: string; gameId: number; score: number; gaveUp: boolean }

/** Reward tier for a score: 0 below the first threshold, 2 at or above the second. Throws on an unknown game. */
export function gameTier(gameId: number, score: number): Tier {
  const key = gameKeyOf(gameId);
  if (!key) throw new Error(`unknown game ${gameId}`);
  const [t1, t2] = GAME_TUNING[key].tiers;
  return score >= t2 ? 2 : score >= t1 ? 1 : 0;
}

/** Merged play effects of a pet's two traits: max chance, summed fun, multiplied energy. */
export function playEffects(pet: Pet): Required<PlayTraitEffect> {
  const out = { giveUpChance: 0, funBonus: 0, energyMul: 1 };
  for (const id of pet.genes.traits) {
    const key = TRAITS.find((t) => t.id === id)?.key;
    const e = key ? PLAY_TRAIT_EFFECTS[key] : undefined;
    if (!e) continue;
    out.giveUpChance = Math.max(out.giveUpChance, e.giveUpChance ?? 0);
    out.funBonus += e.funBonus ?? 0;
    out.energyMul *= e.energyMul ?? 1;
  }
  return out;
}

/** When (ms into the game) this pet gives up, or null if it plays to the end. */
export function giveUpAt(pet: Pet, seed: number, durationMs: number): number | null {
  const rng = createRng(hash32('give-up', seed));
  if (!rng.chance(playEffects(pet).giveUpChance)) return null;
  return Math.round(durationMs * (TUNING.giveUpFrom + rng.next() * (TUNING.giveUpTo - TUNING.giveUpFrom)));
}

export function newSession(env: Env): { sessionId: string; seed: number } {
  return { sessionId: newEggId(env), seed: env.randomU32() >>> 0 };
}

/** A frame's dt: NaN or negative becomes 0, and a long frame (a backgrounded tab) is capped. */
export function clampDt(dtMs: number): number {
  if (!(dtMs > 0)) return 0;
  return Math.min(dtMs, TUNING.gameMaxDtMs);
}

/** Clamp dt, then split it into parts of at most gameSliceMs that sum to it. */
export function slices(dtMs: number): number[] {
  let left = clampDt(dtMs);
  const out: number[] = [];
  while (left > 0) {
    const part = Math.min(left, TUNING.gameSliceMs);
    out.push(part);
    left -= part;
  }
  return out;
}

export const lerp = (a: number, b: number, f: number): number => a + (b - a) * f;

/** Shared end rule: done once t reaches endAt; gaveUp when that is before the full duration. */
export function endState(t: number, endAt: number, durationMs: number): { done: boolean; gaveUp: boolean } {
  const done = t >= endAt;
  return { done, gaveUp: done && endAt < durationMs };
}
