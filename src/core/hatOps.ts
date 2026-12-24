import { HATS, getHat } from '../data/hats';
import type { HatDef } from '../data/hats';
import { DK } from '../data/diaryKinds';
import { withEntry } from './coop';
import { withDiary } from './diary';
import type { Env } from './env';
import type { CoopState, OpResult, PetId } from './types';

export type HatRefusal = 'no-pet' | 'ran-away' | 'away' | 'no-hat';

/** The starter hats plus every known hat in `coop.hats`, in HATS order. Ids this version doesn't know are skipped. */
export function ownedHats(coop: CoopState): HatDef[] {
  const unlocked = coop.hats ?? [];
  return HATS.filter((h) => h.starter === true || unlocked.includes(h.id));
}

/**
 * Put a hat on a pet, swap it, or take it off with `null`. Free and instant: it never advances the pet or touches needs,
 * stats, Bond or `updatedAt`. The first time a pet wears a hat it goes in `hatsTried` and the diary.
 */
export function wearHat(coop: CoopState, petId: PetId, hatId: number | null, env: Env): OpResult {
  const entry = coop.pets[petId];
  if (!entry) return { ok: false, error: 'no-pet' };
  if (entry.life.ranAwayAt !== undefined) return { ok: false, error: 'ran-away' };
  if (entry.life.away !== undefined) return { ok: false, error: 'away' };
  if (hatId === null) {
    const { hat: _old, ...life } = entry.life;
    return { ok: true, coop: withEntry(coop, { ...entry, life }) };
  }
  if (!getHat(hatId) || !ownedHats(coop).some((h) => h.id === hatId)) return { ok: false, error: 'no-hat' };
  if (entry.life.hat === hatId) return { ok: true, coop };
  const worn = { ...entry, life: { ...entry.life, hat: hatId } };
  const tried = entry.life.hatsTried ?? [];
  if (tried.includes(hatId)) return { ok: true, coop: withEntry(coop, worn) };
  const next = withDiary({ ...worn, life: { ...worn.life, hatsTried: [...tried, hatId] } }, { at: env.now(), k: DK.hat, a: hatId });
  return { ok: true, coop: withEntry(coop, next) };
}
