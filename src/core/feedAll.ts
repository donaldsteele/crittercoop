import { BASIC_FOOD_ID, TUNING } from '../data';
import { carable, feedPet } from './coop';
import type { Env } from './env';
import { advance } from './needs';
import type { BondStep, CoopState, OpResult, PetId } from './types';

/** Pets that would eat Chow right now: home, awake, not full, and not hating it. */
export function feedAllIds(c: CoopState, now: number): PetId[] {
  const ids: PetId[] = [];
  for (const id of Object.keys(c.pets)) {
    const found = carable(c, id);
    if (typeof found === 'string') continue;
    const e = advance(found, now);
    if (e.life.sleeping || e.life.needs.hunger >= TUNING.fullAt || e.pet.genes.hatedFood === BASIC_FOOD_ID) continue;
    ids.push(id);
  }
  return ids;
}

/** One tap: Chow for every pet that will eat it, exactly as feeding each one by one. */
export function feedAll(c: CoopState, env: Env): OpResult<{ fed: PetId[]; bondStepUp?: BondStep }> {
  const ids = feedAllIds(c, env.now());
  if (ids.length === 0) return { ok: true, coop: c, fed: [] };
  let next = c;
  const fed: PetId[] = [];
  let step: BondStep | undefined;
  for (const id of ids) {
    const r = feedPet(next, id, BASIC_FOOD_ID, env);
    if (!r.ok) continue;
    next = r.coop;
    fed.push(id);
    if (step === undefined && r.bondStepUp) step = r.bondStepUp;
  }
  return { ok: true, coop: next, fed, ...(step ? { bondStepUp: step } : {}) };
}
