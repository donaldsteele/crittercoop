import { LEAGUE, SPECIES } from '../data';
import type { LeagueOpponent } from '../data';
import { newPetId } from './env';
import type { Env } from './env';
import { rollPet, suggestName } from './generate';
import { createRng } from './rng';
import type { SparPayload } from './sharecode';
import { opponentPayload } from './sparOps';
import type { Pet, PetLife, Stats } from './types';

/** Reserved coop id shared by every computer opponent (League and Sparring partner). */
export const LEAGUE_COOP_ID = 'ffffffff';
export const LEAGUE_TIERS = 8;
const PER_TIER = 3;
const BASE_SPECIES = SPECIES.filter((s) => s.kind !== 'hybrid');
const clamp = (n: number): number => Math.min(100, Math.max(0, n));

export interface LeagueProgress { tier: number; beaten: number[]; champion?: true }

export function progressOf(life: PetLife): LeagueProgress {
  const l = life.league;
  return l ? { tier: l.tier, beaten: [...l.beaten], ...(l.champion ? { champion: true as const } : {}) } : { tier: 1, beaten: [] };
}

export function opponentsOfTier(tier: number): readonly LeagueOpponent[] {
  return LEAGUE.filter((o) => o.tier === tier);
}

/** An opponent is open when its tier is the pet's current tier or an earlier one. */
export function canChallenge(p: LeagueProgress, index: number): boolean {
  const o = LEAGUE[index];
  return o !== undefined && o.tier <= p.tier;
}

export function afterWin(
  p: LeagueProgress, index: number,
): { progress: LeagueProgress; firstWin: boolean; tierUp: number | null; champion: boolean } {
  if (p.beaten.includes(index)) return { progress: p, firstWin: false, tierUp: null, champion: false };
  const beaten = [...p.beaten, index];
  let progress: LeagueProgress = { ...p, beaten };
  let tierUp: number | null = null;
  let champion = false;
  const cleared = opponentsOfTier(p.tier).length === PER_TIER && opponentsOfTier(p.tier).every((o) => beaten.includes(o.index));
  if (cleared) {
    if (p.tier < LEAGUE_TIERS) {
      tierUp = p.tier + 1;
      progress = { ...progress, tier: tierUp };
    } else if (!p.champion) {
      champion = true;
      progress = { ...progress, champion: true };
    }
  }
  return { progress, firstWin: true, tierUp, champion };
}

/** One league opponent as a fresh spar snapshot: its own personality-weighted plan from a fresh nonce. */
export function leaguePayload(index: number, env: Env): SparPayload {
  const o = LEAGUE[index];
  if (!o) throw new Error(`no league opponent ${index}`);
  return opponentPayload({ pet: o.pet, senderCoopId: LEAGUE_COOP_ID, senderCoopName: o.trainer }, env);
}

/** A fresh Sparring partner shaped by `mine`: random base species, stats within 5 of yours, two rollable traits. */
export function partnerPayload(mine: Pet, env: Env): SparPayload {
  const sp = BASE_SPECIES[env.randomU32() % BASE_SPECIES.length]!;
  let id = newPetId(env);
  while (id === mine.id) id = newPetId(env);
  const rolled = rollPet({
    id, speciesId: sp.id, seed: env.randomU32(), now: env.now(),
    origin: { coopId: LEAGUE_COOP_ID, coopName: 'Sparring partner', how: 'copy' },
  });
  const rng = createRng(env.randomU32());
  const stats = Object.fromEntries(
    (Object.keys(mine.stats) as (keyof Stats)[]).map((k) => [k, clamp(mine.stats[k] + rng.range(-5, 5))]),
  ) as unknown as Stats;
  const pet: Pet = { ...rolled, name: suggestName(rng), stage: 'adult', stats };
  return opponentPayload({ pet, senderCoopId: LEAGUE_COOP_ID, senderCoopName: 'Sparring partner' }, env);
}
