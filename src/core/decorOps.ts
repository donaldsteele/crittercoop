import { YARD_SLOTS, getDecor } from '../data/decor';
import { DK } from '../data/diaryKinds';
import { decorOwned, yardPlacements } from './decor';
import { withDiary } from './diary';
import { homeInCoop } from './festival';
import type { CoopState, OpResult, PetEntry, PetId } from './types';

export type DecorRefusal = 'bad-slot' | 'no-decor' | 'wrong-spot';

const refuse = (error: DecorRefusal): OpResult => ({ ok: false, error });

/** The coop with `yard` set to `yard`, or without the field when it is empty. */
function withYard(coop: CoopState, yard: Record<number, number>): CoopState {
  if (Object.keys(yard).length > 0) return { ...coop, yard };
  const { yard: _old, ...rest } = coop;
  return rest;
}

/**
 * Put a piece in a yard spot (v0.18.0), swap the one there (it goes back to the collection), or empty the spot with
 * `null`. Free and instant: it never advances a pet or touches needs, Bond, `updatedAt`, `tally`, goals or festival
 * steps. The first time a piece is ever placed it goes in `decorUsed` and the diary of every pet home in the coop.
 */
export function placeDecor(coop: CoopState, slot: number, decorId: number | null, now: number): OpResult {
  if (!Number.isInteger(slot) || slot < 0 || slot >= YARD_SLOTS.length) return refuse('bad-slot');
  const here = coop.yard?.[slot];
  if (decorId === null) {
    if (here === undefined) return { ok: true, coop };
    const { [slot]: _gone, ...rest } = coop.yard!;
    return { ok: true, coop: withYard(coop, rest) };
  }
  const def = getDecor(decorId);
  if (!def) return refuse('no-decor');
  if (def.spot !== YARD_SLOTS[slot]) return refuse('wrong-spot');
  if (here === decorId) return { ok: true, coop };
  // This spot's own piece is counted back in: count the copies placed everywhere else.
  const { [slot]: _here, ...others } = coop.yard ?? {};
  const placedElsewhere = yardPlacements({ ...coop, yard: others }).filter((p) => p.decorId === decorId).length;
  if (placedElsewhere >= decorOwned(coop, decorId)) return refuse('no-decor');
  const next = withYard(coop, { ...coop.yard, [slot]: decorId });
  const used = coop.decorUsed ?? [];
  if (used.includes(decorId)) return { ok: true, coop: next };
  const pets = Object.fromEntries(Object.entries(coop.pets).map(([id, e]): [PetId, PetEntry] =>
    [id, homeInCoop(e) ? withDiary(e, { at: now, k: DK.decor, a: decorId }) : e]));
  return { ok: true, coop: { ...next, pets, decorUsed: [...used, decorId].sort((a, b) => a - b) } };
}
