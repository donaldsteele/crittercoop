import type { Env } from './env';
import { advance } from './needs';
import type { CoopState, OpResult, PetEntry, PetId } from './types';

const DAY = 86_400_000;

export const sitterOn = (coop: CoopState): boolean => coop.sitter !== undefined;

/** Bring every pet up to now, then let the sitter take them. Eggs are not touched. */
export function startSitter(coop: CoopState, env: Env): OpResult {
  if (sitterOn(coop)) return { ok: false, error: 'already-on' };
  const now = env.now();
  const pets: Record<PetId, PetEntry> = {};
  for (const [id, entry] of Object.entries(coop.pets)) pets[id] = advance(entry, now);
  return { ok: true, coop: { ...coop, pets, sitter: { since: now } } };
}

/**
 * Take the pets back. Coop pets that are home count as just cared for; every pet that is not away gets its clock set to
 * now (an away pet keeps its trip timeline). Returns the whole days the sitter had them.
 */
export function endSitter(coop: CoopState, env: Env): OpResult<{ days: number }> {
  if (!coop.sitter) return { ok: false, error: 'not-on' };
  const now = env.now();
  const pets: Record<PetId, PetEntry> = {};
  for (const [id, entry] of Object.entries(coop.pets)) {
    const { life } = entry;
    if (life.away) {
      pets[id] = entry;
      continue;
    }
    const cared = life.place === 'coop' && life.ranAwayAt === undefined;
    pets[id] = { pet: entry.pet, life: { ...life, updatedAt: now, ...(cared ? { lastCareAt: now } : {}) } };
  }
  const { sitter, ...rest } = coop;
  return { ok: true, coop: { ...rest, pets }, days: Math.max(0, Math.floor((now - sitter.since) / DAY)) };
}
