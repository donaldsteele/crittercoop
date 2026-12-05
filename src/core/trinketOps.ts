import { TRINKETS } from '../data';
import { withEntry } from './coop';
import type { Env } from './env';
import { advance } from './needs';
import type { CoopState, OpResult, PetEntry, PetId } from './types';

/** Pets wearing this trinket. */
export function wornBy(coop: CoopState, trinketId: number): PetEntry[] {
  return Object.values(coop.pets).filter((e) => e.life.wearing === trinketId);
}

export type WearRefusal = 'no-pet' | 'ran-away' | 'no-trinket' | 'in-use';

/** Whether a pet may wear a trinket: the coop must have found one that no other pet needs. */
export function canWear(coop: CoopState, petId: PetId, trinketId: number): { ok: true } | { ok: false; reason: WearRefusal } {
  const entry = coop.pets[petId];
  if (!entry) return { ok: false, reason: 'no-pet' };
  if (entry.life.ranAwayAt !== undefined) return { ok: false, reason: 'ran-away' };
  const found = coop.trinkets?.[trinketId] ?? 0;
  if (!(found > 0) || !TRINKETS.some((t) => t.id === trinketId)) return { ok: false, reason: 'no-trinket' };
  const others = wornBy(coop, trinketId).filter((e) => e.pet.id !== petId).length;
  return others >= found ? { ok: false, reason: 'in-use' } : { ok: true };
}

/** Wear a trinket, or `null` to take it off. Advances the pet first, so the old perk covers the time before. */
export function wearTrinket(coop: CoopState, petId: PetId, trinketId: number | null, env: Env): OpResult {
  const entry = coop.pets[petId];
  if (!entry) return { ok: false, error: 'no-pet' };
  if (entry.life.ranAwayAt !== undefined) return { ok: false, error: 'ran-away' };
  if (trinketId !== null) {
    const can = canWear(coop, petId, trinketId);
    if (!can.ok) return { ok: false, error: can.reason };
  }
  const advanced = advance(entry, env.now());
  const { wearing: _old, ...rest } = advanced.life;
  const life = trinketId === null ? rest : { ...rest, wearing: trinketId };
  return { ok: true, coop: withEntry(coop, { ...advanced, life }) };
}
